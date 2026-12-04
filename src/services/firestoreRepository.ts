import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  runTransaction,
  Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  OperationType,
  formatFirestoreError,
  handleFirestoreError,
  isPermissionDeniedError,
} from '../firebase';
import {
  GrandPrixEvent,
  TicketType,
  EventCategory,
  Concert,
  PremiumPackage,
  HeroBanner,
  TicketPackage,
  DiscountCode,
  BookingReservation,
  Order,
  EmailJob,
  InventoryMutation,
  AuditLog,
  UserProfile,
  CartItem,
  AllocatedSeatRecord,
} from '../types';
import {
  allocateAndHoldSeatsOnTicket,
  confirmAllocatedSeatsOnTicket,
  hasActiveSeatBlocks,
  releaseHeldSeatsOnTicket,
  syncTicketCountsFromSeatBlocks,
} from './seatAllocationEngine';

export const COLLECTIONS = {
  EVENTS: 'events',
  TICKETS: 'tickets',
  CATEGORIES: 'categories',
  HERO_BANNERS: 'heroBanners',
  TICKET_PACKAGES: 'ticketPackages',
  CONCERTS: 'concerts',
  PREMIUM_PACKAGES: 'premiumPackages',
  DISCOUNTS: 'discounts',
  RESERVATIONS: 'reservations',
  ORDERS: 'orders',
  EMAIL_JOBS: 'emailJobs',
  INVENTORY_LEDGER: 'inventoryLedger',
  AUDIT_LOGS: 'auditLogs',
  USERS: 'users',
  ADMINS: 'admins',
  SETTINGS: 'settings',
} as const;

let pendingAdminAuthPromise: Promise<boolean> | null = null;

/**
 * Ensures Firebase Auth has an active admin session before performing admin catalog writes.
 */
export async function ensureAdminFirebaseSession(): Promise<boolean> {
  const current = auth.currentUser;
  const email = (current?.email || '').trim().toLowerCase();
  if (
    current &&
    (email === 'adminwebapp@mastrotickets.co' || email === 'adilthengilan123@gmail.com')
  ) {
    return true;
  }

  if (pendingAdminAuthPromise) {
    return pendingAdminAuthPromise;
  }

  pendingAdminAuthPromise = (async () => {
    try {
      const { signInWithEmailAndPassword, createUserWithEmailAndPassword } = await import('firebase/auth');
      try {
        await signInWithEmailAndPassword(auth, 'adminWebapp@mastrotickets.co', 'MastroTickets.co');
        return true;
      } catch {
        await createUserWithEmailAndPassword(auth, 'adminWebapp@mastrotickets.co', 'MastroTickets.co');
        return true;
      }
    } catch {
      return Boolean(auth.currentUser);
    } finally {
      pendingAdminAuthPromise = null;
    }
  })();

  return pendingAdminAuthPromise;
}

/**
 * Deeply removes `undefined` keys before writing to Firestore.
 */
export function sanitizeForFirestore<T>(input: T): T {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (typeof input === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (value !== undefined) {
        clean[key] = sanitizeForFirestore(value);
      }
    }
    return clean as T;
  }
  return input;
}

function logNonFatalSnapshotError(
  error: unknown,
  path: string,
  onError?: (info: string) => void
) {
  if (error instanceof Error && (error.name === 'AbortError' || error.message?.includes('aborted'))) {
    return;
  }
  const errInfo = formatFirestoreError(error, OperationType.LIST, path);
  console.warn('Firestore snapshot notice:', JSON.stringify(errInfo));
  if (onError) {
    onError(errInfo.error);
  }
}

export function subscribeToCollection<T>(
  collectionName: string,
  onData: (items: T[]) => void,
  onError?: (message: string) => void,
  constraints?: { field: string; value: string }
): Unsubscribe {
  const colRef = collection(db, collectionName);
  const q = constraints
    ? query(colRef, where(constraints.field, '==', constraints.value))
    : colRef;

  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => ({
        ...(d.data() as Record<string, unknown>),
        id: ((d.data() as Record<string, unknown>).id as string) || d.id,
      })) as T[];
      onData(rows);
    },
    (error) => {
      logNonFatalSnapshotError(error, collectionName, onError);
    }
  );
}

export async function fetchCollectionOnce<T>(collectionName: string): Promise<T[]> {
  try {
    const snap = await getDocs(collection(db, collectionName));
    return snap.docs.map((d) => ({
      ...(d.data() as Record<string, unknown>),
      id: ((d.data() as Record<string, unknown>).id as string) || d.id,
    })) as T[];
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || error.message?.includes('aborted'))) {
      return [];
    }
    if (isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.LIST, collectionName);
    }
    throw error;
  }
}

export interface UserProfileFetchResult {
  profile: UserProfile | null;
  permissionDenied: boolean;
}

export async function fetchUserProfileStatus(uid: string): Promise<UserProfileFetchResult> {
  if (!uid || uid === 'guest') return { profile: null, permissionDenied: false };
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.USERS, uid));
    if (!snap.exists()) return { profile: null, permissionDenied: false };
    return { profile: snap.data() as UserProfile, permissionDenied: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      console.warn(
        `Firestore rules notice (get users/${uid}): Publish firestore.rules to project mastro-tickets to enable cloud profile sync.`
      );
      return { profile: null, permissionDenied: true };
    }
    console.warn('Unable to fetch user profile doc:', error);
    return { profile: null, permissionDenied: false };
  }
}

export async function fetchUserProfileDoc(uid: string): Promise<UserProfile | null> {
  const { profile } = await fetchUserProfileStatus(uid);
  return profile;
}

export async function checkIsAdminDoc(uid: string): Promise<boolean> {
  if (!uid || uid === 'guest') return false;
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.ADMINS, uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export const BLOCKED_TEST_AND_DUMMY_IDS = new Set<string>([
  'gp-abu-dhabi-2026',
  'gp-abudhabi-2026',
  'gp-hungary-2026',
  'tkt-hungary-super-gold-3day',
  't-abu-hill-sun',
  't-abu-hill-wknd',
  't-abu-main-sun',
  't-abu-main-wknd',
  't-abu-marina-wknd',
  't-abu-north-sat',
  't-abu-north-wknd',
  't-abu-south-wknd',
  't-abu-suite-north',
  't-abu-west-wknd',
  'cat-general-admission',
  'cat-grandstand',
  'cat-paddock-club',
  'cat-vip-hospitality',
  'conc-yasalam-friday-2026',
  'conc-yasalam-saturday-2026',
  'conc-yasalam-sunday-2026',
  'pkg-yas-marina-views-suite-2026',
  'pkg-yas-paddock-club-2026',
  'disc-abu-dhabi-main',
  'disc-vip-cash',
  'disc-yas-island',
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

export function isTestOrDummyRecord(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const rec = item as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id.trim() : '';
  const eventId = typeof rec.eventId === 'string' ? rec.eventId.trim() : '';
  const slug = typeof rec.slug === 'string' ? rec.slug.trim().toLowerCase() : '';
  const name = typeof rec.name === 'string' ? rec.name.trim().toLowerCase() : '';
  const code = typeof rec.code === 'string' ? rec.code.trim().toUpperCase() : '';

  if (id && BLOCKED_TEST_AND_DUMMY_IDS.has(id)) return true;
  if (eventId && BLOCKED_TEST_AND_DUMMY_IDS.has(eventId)) return true;
  if (code && BLOCKED_TEST_AND_DUMMY_IDS.has(code)) return true;

  if (
    id.includes('test-strict') ||
    id.includes('live-verify') ||
    id.includes('tkt-yas-main-verify') ||
    id.startsWith('qa-') ||
    eventId.includes('test-strict') ||
    eventId.includes('live-verify') ||
    slug === 'test-strict' ||
    slug === 'live-verify' ||
    name === 'test strict event' ||
    name === 'test pass' ||
    name === 'qa test ticket'
  ) {
    return true;
  }

  return false;
}

export async function saveDocument<T extends { id: string }>(
  collectionName: string,
  item: T,
  requireAdminAuth = false
): Promise<void> {
  if (isTestOrDummyRecord(item)) {
    return;
  }
  const path = `${collectionName}/${item.id}`;
  try {
    if (requireAdminAuth) {
      await ensureAdminFirebaseSession();
    }
    await setDoc(doc(db, collectionName, item.id), sanitizeForFirestore(item), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveRaceDayOptionsDoc(options: string[]): Promise<void> {
  const path = `${COLLECTIONS.SETTINGS}/raceDayOptions`;
  try {
    await ensureAdminFirebaseSession();
    await setDoc(
      doc(db, COLLECTIONS.SETTINGS, 'raceDayOptions'),
      sanitizeForFirestore({
        id: 'raceDayOptions',
        options,
        updatedAt: new Date().toISOString(),
      }),
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeToRaceDayOptions(
  onData: (options: string[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, COLLECTIONS.SETTINGS, 'raceDayOptions'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as { options?: unknown };
        if (Array.isArray(data?.options)) {
          const valid = data.options
            .map((o) => (typeof o === 'string' ? o.trim() : ''))
            .filter(Boolean);
          if (valid.length > 0) {
            onData(valid);
          }
        }
      }
    },
    (error) => {
      logNonFatalSnapshotError(error, `${COLLECTIONS.SETTINGS}/raceDayOptions`, onError);
    }
  );
}

export async function saveUserProfileDoc(
  profile: UserProfile
): Promise<{ saved: boolean; permissionDenied?: boolean }> {
  if (!profile.uid || profile.uid === 'guest' || !profile.email) {
    return { saved: false };
  }
  const path = `${COLLECTIONS.USERS}/${profile.uid}`;
  try {
    await setDoc(
      doc(db, COLLECTIONS.USERS, profile.uid),
      sanitizeForFirestore({
        uid: profile.uid,
        email: profile.email,
        displayName: profile.displayName || profile.email.split('@')[0] || 'Mastro Member',
        phone: profile.phone || '',
        country: profile.country || 'Hungary',
        role: profile.role === 'admin' ? 'admin' : 'customer',
        ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
        emailVerified: Boolean(profile.emailVerified),
        authProvider: profile.authProvider || 'google',
        updatedAt: new Date().toISOString(),
      }),
      { merge: true }
    );
    return { saved: true };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      console.warn(
        `Firestore rules notice (write ${path}): Publish firestore.rules to project mastro-tickets to enable cloud profile writes.`
      );
      return { saved: false, permissionDenied: true };
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeDocument(
  collectionName: string,
  docId: string,
  requireAdminAuth = true
): Promise<void> {
  const path = `${collectionName}/${docId}`;
  try {
    if (requireAdminAuth) {
      await ensureAdminFirebaseSession();
    }
    await deleteDoc(doc(db, collectionName, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Atomic Firestore transaction to verify live stock and reserve tickets for 10 minutes.
 * Prevents two simultaneous buyers from overselling the same ticket category.
 */
export async function reserveTicketsTransaction(params: {
  reservation: BookingReservation;
  previousReservationId?: string;
}): Promise<{
  success: boolean;
  code?: string;
  message?: string;
  updatedTickets?: TicketType[];
  ledgerEntries?: InventoryMutation[];
  updatedReservation?: BookingReservation;
}> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const reservationPath = `${COLLECTIONS.RESERVATIONS}/${params.reservation.id}`;

  try {
    const result = await runTransaction(db, async (tx) => {
      // Aggregate requested quantities per ticketTypeId
      const reqByTicket = new Map<string, number>();
      for (const item of params.reservation.items) {
        if (item.isAddon) continue;
        reqByTicket.set(item.ticketTypeId, (reqByTicket.get(item.ticketTypeId) || 0) + item.quantity);
      }

      // 1. Read previous active reservation if replacing
      const prevRestoredByTicket = new Map<string, number>();
      let prevResRef: ReturnType<typeof doc> | null = null;
      const prevResId =
        params.previousReservationId && params.previousReservationId !== params.reservation.id
          ? params.previousReservationId
          : undefined;

      if (prevResId) {
        const candidateRef = doc(db, COLLECTIONS.RESERVATIONS, prevResId);
        const prevSnap = await tx.get(candidateRef);
        if (prevSnap.exists()) {
          const prevData = prevSnap.data() as BookingReservation;
          if (prevData.status === 'active') {
            prevResRef = candidateRef;
            for (const prevItem of prevData.items || []) {
              if (prevItem.isAddon) continue;
              prevRestoredByTicket.set(
                prevItem.ticketTypeId,
                (prevRestoredByTicket.get(prevItem.ticketTypeId) || 0) + prevItem.quantity
              );
            }
          }
        }
      }

      // 2. Read all affected ticket docs before any writes
      const allTicketIds = new Set<string>([...reqByTicket.keys(), ...prevRestoredByTicket.keys()]);
      const ticketMap = new Map<string, { ref: ReturnType<typeof doc>; ticket: TicketType }>();

      for (const ticketId of allTicketIds) {
        const tRef = doc(db, COLLECTIONS.TICKETS, ticketId);
        const tSnap = await tx.get(tRef);
        if (!tSnap.exists()) {
          if (reqByTicket.has(ticketId)) {
            throw new Error('Selected ticket category is no longer available.');
          }
          continue;
        }
        const ticket = { ...(tSnap.data() as TicketType), id: tSnap.id };
        ticketMap.set(ticketId, { ref: tRef, ticket });
      }

      // 3. Release any previous active reservation holds first (in-memory on ticketMap)
      const workingTickets = new Map<string, { ref: ReturnType<typeof doc>; prevStock: number; ticket: TicketType }>();
      for (const [ticketId, { ref, ticket }] of ticketMap.entries()) {
        const prevStock = ticket.availableQuantity;
        let currentTicket = ticket;
        const restoredFromPrev = prevRestoredByTicket.get(ticketId) || 0;

        if (prevResId && (restoredFromPrev > 0 || hasActiveSeatBlocks(currentTicket))) {
          const released = releaseHeldSeatsOnTicket(currentTicket, {
            reservationId: prevResId,
            fallbackQuantityToRestore: restoredFromPrev,
            nowMs,
          });
          currentTicket = released.updatedTicket;
        }

        workingTickets.set(ticketId, { ref, prevStock, ticket: currentTicket });
      }

      // 4. Allocate and hold seats for every requested ticket
      const allocatedSeatsByTicket = new Map<string, AllocatedSeatRecord[]>();
      for (const [ticketId, requestedQty] of reqByTicket.entries()) {
        const entry = workingTickets.get(ticketId);
        if (!entry) {
          throw new Error('Selected ticket category is no longer available.');
        }

        const allocRes = allocateAndHoldSeatsOnTicket(entry.ticket, requestedQty, {
          reservationId: params.reservation.id,
          reservationReference: params.reservation.reservationReference,
          expiresAt: params.reservation.expiresAt,
          customerEmail: params.reservation.customerEmail,
          nowMs,
        });

        if (!allocRes.success) {
          throw new Error(
            allocRes.error ||
              `Only ${entry.ticket.availableQuantity} ticket(s) currently remain for ${entry.ticket.name}.`
          );
        }

        entry.ticket = allocRes.updatedTicket;
        allocatedSeatsByTicket.set(ticketId, allocRes.allocatedSeats);
      }

      // 5. Execute atomic writes
      const updatedTickets: TicketType[] = [];
      const ledgerEntries: InventoryMutation[] = [];

      if (prevResRef) {
        tx.update(prevResRef, { status: 'released' });
      }

      for (const [ticketId, { ref, prevStock, ticket }] of workingTickets.entries()) {
        const heldQty = reqByTicket.get(ticketId) || 0;
        const restoredQty = prevRestoredByTicket.get(ticketId) || 0;
        if (heldQty === 0 && restoredQty === 0) continue;

        const updatePayload: Record<string, unknown> = {
          availableQuantity: ticket.availableQuantity,
          status: ticket.status,
          updatedAt: nowIso,
        };
        if (hasActiveSeatBlocks(ticket)) {
          updatePayload.seatBlocks = sanitizeForFirestore(ticket.seatBlocks);
        }

        tx.update(ref, updatePayload);
        updatedTickets.push(ticket);

        if (heldQty > 0) {
          const allocatedForTkt = allocatedSeatsByTicket.get(ticketId) || [];
          const seatNote =
            allocatedForTkt.length > 0
              ? ` [Auto-allocated ${allocatedForTkt[0].blockName}: seats ${allocatedForTkt.map((s) => s.seatNumber).join(', ')}]`
              : '';
          const ledgerEntry: InventoryMutation = {
            id: `inv-hold-${Date.now()}-${ticketId}-${Math.random().toString(36).slice(2, 5)}`,
            timestamp: nowIso,
            type: 'RESERVATION_CREATED',
            ticketTypeId: ticket.id,
            ticketName: ticket.name,
            quantityDelta: -heldQty,
            previousStock: prevStock,
            newStock: ticket.availableQuantity,
            referenceId: params.reservation.reservationReference,
            notes: `10-minute Firestore hold for ${params.reservation.reservationReference} (${heldQty} pass(es)).${seatNote}`,
          };
          tx.set(doc(db, COLLECTIONS.INVENTORY_LEDGER, ledgerEntry.id), sanitizeForFirestore(ledgerEntry));
          ledgerEntries.push(ledgerEntry);
        }
      }

      // Attach allocatedSeats & allocatedSeatIds to the reservation items
      const seatOffsetByTicket = new Map<string, number>();
      const enrichedItems: CartItem[] = params.reservation.items.map((item) => {
        if (item.isAddon) return item;
        const allAllocated = allocatedSeatsByTicket.get(item.ticketTypeId) || [];
        if (allAllocated.length === 0) return item;
        const offset = seatOffsetByTicket.get(item.ticketTypeId) || 0;
        const slice = allAllocated.slice(offset, offset + item.quantity);
        seatOffsetByTicket.set(item.ticketTypeId, offset + item.quantity);
        return {
          ...item,
          allocatedSeats: slice,
          allocatedSeatIds: slice.map((s) => s.seatId),
        };
      });

      const updatedReservation: BookingReservation = {
        ...params.reservation,
        items: enrichedItems,
      };

      tx.set(
        doc(db, COLLECTIONS.RESERVATIONS, updatedReservation.id),
        sanitizeForFirestore(updatedReservation)
      );

      return { updatedTickets, ledgerEntries, updatedReservation };
    });

    return { success: true, ...result };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      console.warn('Firestore rules notice (reserve):', JSON.stringify(formatFirestoreError(error, OperationType.WRITE, reservationPath)));
      return {
        success: false,
        code: 'PERMISSION_DENIED',
        message: 'Permission denied while reserving inventory in Firestore.',
      };
    }
    const message = error instanceof Error ? error.message : 'Unable to reserve tickets right now.';
    return {
      success: false,
      code:
        message.toLowerCase().includes('only') ||
        message.toLowerCase().includes('insufficient') ||
        message.toLowerCase().includes('cannot allocate')
          ? 'INSUFFICIENT_INVENTORY'
          : 'RESERVATION_ERROR',
      message,
    };
  }
}

/**
 * Idempotently releases an active Firestore reservation and returns stock & held seat blocks to available status.
 */
export async function releaseReservationTransaction(
  reservationId: string,
  reason: 'expired' | 'released'
): Promise<boolean> {
  if (!reservationId) return false;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  try {
    return await runTransaction(db, async (tx) => {
      const resRef = doc(db, COLLECTIONS.RESERVATIONS, reservationId);
      const resSnap = await tx.get(resRef);
      if (!resSnap.exists()) return false;

      const resData = resSnap.data() as BookingReservation;
      if (resData.status !== 'active') return false; // Idempotent guard

      const qtyByTicket = new Map<string, number>();
      const seatIdsByTicket = new Map<string, string[]>();
      for (const item of resData.items || []) {
        if (item.isAddon) continue;
        qtyByTicket.set(item.ticketTypeId, (qtyByTicket.get(item.ticketTypeId) || 0) + item.quantity);
        if (Array.isArray(item.allocatedSeatIds) && item.allocatedSeatIds.length > 0) {
          const existing = seatIdsByTicket.get(item.ticketTypeId) || [];
          seatIdsByTicket.set(item.ticketTypeId, [...existing, ...item.allocatedSeatIds]);
        }
      }

      const ticketDocs: Array<{ ref: ReturnType<typeof doc>; ticket: TicketType; qty: number }> = [];
      for (const [ticketId, qty] of qtyByTicket.entries()) {
        const tRef = doc(db, COLLECTIONS.TICKETS, ticketId);
        const tSnap = await tx.get(tRef);
        if (tSnap.exists()) {
          ticketDocs.push({
            ref: tRef,
            ticket: { ...(tSnap.data() as TicketType), id: tSnap.id },
            qty,
          });
        }
      }

      for (const { ref, ticket, qty } of ticketDocs) {
        const prevStock = ticket.availableQuantity;
        const released = releaseHeldSeatsOnTicket(ticket, {
          reservationId,
          seatIds: seatIdsByTicket.get(ticket.id),
          fallbackQuantityToRestore: qty,
          nowMs,
        });
        const nextTicket = released.updatedTicket;

        const updatePayload: Record<string, unknown> = {
          availableQuantity: nextTicket.availableQuantity,
          status: nextTicket.status,
          updatedAt: nowIso,
        };
        if (hasActiveSeatBlocks(nextTicket)) {
          updatePayload.seatBlocks = sanitizeForFirestore(nextTicket.seatBlocks);
        }

        tx.update(ref, updatePayload);

        const ledgerEntry: InventoryMutation = {
          id: `inv-rel-${Date.now()}-${ticket.id}-${Math.random().toString(36).slice(2, 5)}`,
          timestamp: nowIso,
          type: 'RESERVATION_EXPIRED_RELEASED',
          ticketTypeId: ticket.id,
          ticketName: ticket.name,
          quantityDelta: qty,
          previousStock: prevStock,
          newStock: nextTicket.availableQuantity,
          referenceId: resData.reservationReference,
          notes: `Firestore reservation ${reason}: restored +${qty} pass(es).`,
        };
        tx.set(doc(db, COLLECTIONS.INVENTORY_LEDGER, ledgerEntry.id), sanitizeForFirestore(ledgerEntry));
      }

      tx.update(resRef, { status: reason });
      return true;
    });
  } catch (error) {
    console.warn('Firestore reservation release notice:', error);
    return false;
  }
}

/**
 * Atomically persists a confirmed order, finalizes any active reservation (converting held seat blocks to sold),
 * or allocates & deducts stock directly if no hold was active, increments promo usage, and logs email + audit trail.
 */
export async function completeOrderTransaction(params: {
  order: Order;
  cartItems: CartItem[];
  activeReservationId?: string;
  appliedDiscountId?: string;
  emailJob: EmailJob;
  auditLog: AuditLog;
}): Promise<void> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const orderPath = `${COLLECTIONS.ORDERS}/${params.order.id}`;

  try {
    await runTransaction(db, async (tx) => {
      // 1. Check active reservation if provided
      const heldByTicket = new Map<string, number>();
      const heldSeatIdsByTicket = new Map<string, string[]>();
      let activeResRef: ReturnType<typeof doc> | null = null;
      let activeResRefCode = '';

      if (params.activeReservationId) {
        const candidateRef = doc(db, COLLECTIONS.RESERVATIONS, params.activeReservationId);
        const resSnap = await tx.get(candidateRef);
        if (resSnap.exists()) {
          const resData = resSnap.data() as BookingReservation;
          if (resData.status === 'active') {
            activeResRef = candidateRef;
            activeResRefCode = resData.reservationReference;
            for (const item of resData.items || []) {
              if (item.isAddon) continue;
              heldByTicket.set(
                item.ticketTypeId,
                (heldByTicket.get(item.ticketTypeId) || 0) + item.quantity
              );
              if (Array.isArray(item.allocatedSeatIds) && item.allocatedSeatIds.length > 0) {
                const prevIds = heldSeatIdsByTicket.get(item.ticketTypeId) || [];
                heldSeatIdsByTicket.set(item.ticketTypeId, [...prevIds, ...item.allocatedSeatIds]);
              }
            }
          }
        }
      }

      // 2. Verify & prepare ticket confirmations/deductions
      const reqByTicket = new Map<string, number>();
      for (const item of params.cartItems) {
        if (item.isAddon) continue;
        reqByTicket.set(item.ticketTypeId, (reqByTicket.get(item.ticketTypeId) || 0) + item.quantity);
        if (Array.isArray(item.allocatedSeatIds) && item.allocatedSeatIds.length > 0) {
          const prevIds = heldSeatIdsByTicket.get(item.ticketTypeId) || [];
          const merged = Array.from(new Set([...prevIds, ...item.allocatedSeatIds]));
          heldSeatIdsByTicket.set(item.ticketTypeId, merged);
        }
      }

      const deductions: Array<{
        ref: ReturnType<typeof doc>;
        ticket: TicketType;
        deductQty: number;
        totalQty: number;
      }> = [];

      for (const [ticketId, totalQty] of reqByTicket.entries()) {
        const alreadyHeld = heldByTicket.get(ticketId) || 0;
        const remainingToDeduct = Math.max(0, totalQty - alreadyHeld);
        const tRef = doc(db, COLLECTIONS.TICKETS, ticketId);
        const tSnap = await tx.get(tRef);
        if (tSnap.exists()) {
          const ticket = { ...(tSnap.data() as TicketType), id: tSnap.id };
          if (!hasActiveSeatBlocks(ticket) && remainingToDeduct > 0 && ticket.availableQuantity < remainingToDeduct) {
            throw new Error(
              `Insufficient live inventory remaining for ${ticket.name}. Only ${ticket.availableQuantity} available.`
            );
          }
          deductions.push({ ref: tRef, ticket, deductQty: remainingToDeduct, totalQty });
        }
      }

      // 3. Check applied discount
      let discountRef: ReturnType<typeof doc> | null = null;
      let nextDiscountUsedCount = 0;
      if (params.appliedDiscountId) {
        const dRef = doc(db, COLLECTIONS.DISCOUNTS, params.appliedDiscountId);
        const dSnap = await tx.get(dRef);
        if (dSnap.exists()) {
          const dData = dSnap.data() as DiscountCode;
          if (dData.active && dData.usedCount < dData.maxUsage) {
            discountRef = dRef;
            nextDiscountUsedCount = dData.usedCount + 1;
          }
        }
      }

      // 4. Write all mutations atomically
      for (const { ref, ticket, deductQty, totalQty } of deductions) {
        const prevStock = ticket.availableQuantity;

        if (hasActiveSeatBlocks(ticket)) {
          const confirmed = confirmAllocatedSeatsOnTicket(ticket, {
            reservationId: params.activeReservationId,
            seatIds: heldSeatIdsByTicket.get(ticket.id),
            quantity: totalQty,
            orderId: params.order.id,
            orderNumber: params.order.orderNumber,
            customerEmail: params.order.customerEmail,
            nowMs,
          });
          const nextTicket = confirmed.updatedTicket;
          tx.update(ref, {
            availableQuantity: nextTicket.availableQuantity,
            status: nextTicket.status,
            seatBlocks: sanitizeForFirestore(nextTicket.seatBlocks),
            updatedAt: nowIso,
          });

          const ledgerEntry: InventoryMutation = {
            id: `inv-conf-${Date.now()}-${ticket.id}-${Math.random().toString(36).slice(2, 5)}`,
            timestamp: nowIso,
            type: 'PAYMENT_CONFIRMED_DEDUCTED',
            ticketTypeId: ticket.id,
            ticketName: ticket.name,
            quantityDelta: -(prevStock - nextTicket.availableQuantity),
            previousStock: prevStock,
            newStock: nextTicket.availableQuantity,
            referenceId: params.order.id,
            notes: `Confirmed order #${params.order.orderNumber} (${totalQty} allocated seat(s): ${confirmed.confirmedSeats.map((s) => `${s.blockName} #${s.seatNumber}`).join(', ')}).`,
          };
          tx.set(doc(db, COLLECTIONS.INVENTORY_LEDGER, ledgerEntry.id), sanitizeForFirestore(ledgerEntry));
        } else {
          const nextStock = deductQty > 0 ? Math.max(0, prevStock - deductQty) : prevStock;
          if (deductQty > 0) {
            const nextStatus: TicketType['status'] =
              nextStock <= 0 ? 'sold_out' : nextStock < 30 ? 'low_inventory' : 'available';
            tx.update(ref, {
              availableQuantity: nextStock,
              status: nextStatus,
              updatedAt: nowIso,
            });
          }

          const ledgerEntry: InventoryMutation = {
            id: `inv-conf-${Date.now()}-${ticket.id}-${Math.random().toString(36).slice(2, 5)}`,
            timestamp: nowIso,
            type: 'PAYMENT_CONFIRMED_DEDUCTED',
            ticketTypeId: ticket.id,
            ticketName: ticket.name,
            quantityDelta: -deductQty,
            previousStock: prevStock,
            newStock: nextStock,
            referenceId: params.order.id,
            notes:
              deductQty === 0
                ? `Confirmed order #${params.order.orderNumber} from active hold ${activeResRefCode} (${totalQty} pass(es), already held).`
                : `Confirmed order #${params.order.orderNumber}. Deducted ${deductQty} pass(es).`,
          };
          tx.set(doc(db, COLLECTIONS.INVENTORY_LEDGER, ledgerEntry.id), sanitizeForFirestore(ledgerEntry));
        }
      }

      if (activeResRef) {
        tx.update(activeResRef, { status: 'confirmed' });
      }

      if (discountRef) {
        tx.update(discountRef, { usedCount: nextDiscountUsedCount });
      }

      tx.set(doc(db, COLLECTIONS.ORDERS, params.order.id), sanitizeForFirestore(params.order));
      tx.set(doc(db, COLLECTIONS.EMAIL_JOBS, params.emailJob.id), sanitizeForFirestore(params.emailJob));
      tx.set(doc(db, COLLECTIONS.AUDIT_LOGS, params.auditLog.id), sanitizeForFirestore(params.auditLog));
    });
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.CREATE, orderPath);
    }
    throw error;
  }
}

export function normalizeTicketForFirestore(
  rawTicket: TicketType,
  options?: { preserveManualCountsIfMismatch?: boolean }
): TicketType & { updatedAt: string } {
  const ticket = syncTicketCountsFromSeatBlocks(rawTicket, Date.now(), options);
  const rawAvail = Number(ticket.availableQuantity);
  const cleanAvail = Number.isFinite(rawAvail) ? Math.max(0, Math.min(500000, Math.round(rawAvail))) : 0;
  const rawCap = Number(ticket.capacity);
  const cleanCap = Number.isFinite(rawCap)
    ? Math.max(cleanAvail, Math.min(500000, Math.round(rawCap)))
    : Math.max(cleanAvail, 100);
  const rawPrice = Number(ticket.price);
  const cleanPrice = Number.isFinite(rawPrice) ? Math.max(0, rawPrice) : 0;
  const rawFee = Number(ticket.fee);
  const cleanFee = Number.isFinite(rawFee) ? Math.max(0, rawFee) : 0;
  const rawMax = Number(ticket.maxPerOrder);
  const cleanMaxPerOrder = Number.isFinite(rawMax)
    ? Math.max(1, Math.min(50, Math.round(rawMax)))
    : 10;

  const validStatuses: Array<TicketType['status']> = ['available', 'low_inventory', 'sold_out'];
  const cleanStatus: TicketType['status'] =
    cleanAvail === 0
      ? 'sold_out'
      : validStatuses.includes(ticket.status)
      ? ticket.status
      : 'available';

  const cleanCover = String(ticket.coverImage || ticket.imageUrl || '').slice(0, 1000);

  return {
    id: String(ticket.id || `tkt-${Date.now()}`).trim(),
    eventId: String(ticket.eventId || '').trim(),
    ...(ticket.eventType ? { eventType: ticket.eventType } : {}),
    category: String(ticket.category || 'general_admission').trim().slice(0, 120),
    ...(ticket.ticketType ? { ticketType: String(ticket.ticketType).trim().slice(0, 120) } : {}),
    raceDay: String(ticket.raceDay || 'Single-Day Pass').trim().slice(0, 64),
    name: String(ticket.name || 'Event Ticket Pass').trim().slice(0, 200),
    section: String(ticket.section || '').trim().slice(0, 200),
    ...(ticket.shortDescription ? { shortDescription: String(ticket.shortDescription).slice(0, 1000) } : {}),
    description: String(ticket.description || '').slice(0, 6000),
    price: cleanPrice,
    ...(ticket.originalPrice !== undefined && Number.isFinite(Number(ticket.originalPrice))
      ? { originalPrice: Math.max(0, Number(ticket.originalPrice)) }
      : {}),
    fee: cleanFee,
    capacity: cleanCap,
    availableQuantity: cleanAvail,
    features: Array.isArray(ticket.features)
      ? ticket.features
          .map((f) => (typeof f === 'string' ? f.trim() : ''))
          .filter(Boolean)
          .slice(0, 40)
      : [],
    ...(Array.isArray(ticket.benefits)
      ? {
          benefits: ticket.benefits
            .map((b) => (typeof b === 'string' ? b.trim() : ''))
            .filter(Boolean)
            .slice(0, 40),
        }
      : {}),
    ...(ticket.accessInfo ? { accessInfo: String(ticket.accessInfo).slice(0, 2000) } : {}),
    ...(ticket.entryConditions ? { entryConditions: String(ticket.entryConditions).slice(0, 2000) } : {}),
    ...(ticket.termsAndConditions ? { termsAndConditions: String(ticket.termsAndConditions).slice(0, 4000) } : {}),
    isAssignedSeating: Boolean(ticket.isAssignedSeating),
    deliveryType: ticket.deliveryType || 'instant_eticket',
    status: cleanStatus,
    maxPerOrder: cleanMaxPerOrder,
    imageUrl: cleanCover,
    ...(cleanCover ? { coverImage: cleanCover } : {}),
    ...(ticket.packageImage ? { packageImage: String(ticket.packageImage).slice(0, 1000) } : {}),
    ...(Array.isArray(ticket.galleryImages)
      ? {
          galleryImages: ticket.galleryImages
            .map((g) => (typeof g === 'string' ? g.trim() : ''))
            .filter(Boolean)
            .slice(0, 20),
        }
      : {}),
    ...(ticket.packageId ? { packageId: String(ticket.packageId).trim() } : {}),
    ...(ticket.packageName ? { packageName: String(ticket.packageName).trim().slice(0, 200) } : {}),
    ...(ticket.packageDescription ? { packageDescription: String(ticket.packageDescription).slice(0, 2000) } : {}),
    ...(ticket.saleStartDate ? { saleStartDate: String(ticket.saleStartDate).trim() } : {}),
    ...(ticket.saleEndDate ? { saleEndDate: String(ticket.saleEndDate).trim() } : {}),
    ...(ticket.displayOrder !== undefined && Number.isFinite(Number(ticket.displayOrder))
      ? { displayOrder: Number(ticket.displayOrder) }
      : {}),
    ...(ticket.vatIncluded !== undefined ? { vatIncluded: Boolean(ticket.vatIncluded) } : {}),
    ...(ticket.vatRate !== undefined && Number.isFinite(Number(ticket.vatRate))
      ? { vatRate: Number(ticket.vatRate) }
      : {}),
    ...(ticket.motorsportDetails ? { motorsportDetails: ticket.motorsportDetails } : {}),
    ...(ticket.concertDetails ? { concertDetails: ticket.concertDetails } : {}),
    ...(ticket.festivalDetails ? { festivalDetails: ticket.festivalDetails } : {}),
    ...(ticket.sportsDetails ? { sportsDetails: ticket.sportsDetails } : {}),
    ...(Array.isArray(ticket.customAttributes)
      ? {
          customAttributes: ticket.customAttributes
            .filter((attr) => attr && typeof attr.label === 'string' && attr.label.trim())
            .map((attr) => ({
              label: attr.label.trim().slice(0, 120),
              value: String(attr.value || '').trim().slice(0, 500),
            }))
            .slice(0, 30),
        }
      : {}),
    ...(Array.isArray(ticket.seatBlocks) ? { seatBlocks: ticket.seatBlocks } : {}),
    ...(ticket.seatAllocationRules ? { seatAllocationRules: ticket.seatAllocationRules } : {}),
    updatedAt: new Date().toISOString(),
  };
}

export async function saveEventDoc(event: GrandPrixEvent): Promise<void> {
  return saveDocument(COLLECTIONS.EVENTS, event, true);
}

export async function saveTicketDoc(
  ticket: TicketType,
  options?: { preserveManualCountsIfMismatch?: boolean }
): Promise<void> {
  const normalized = normalizeTicketForFirestore(ticket, options);
  if (isTestOrDummyRecord(normalized)) {
    return;
  }
  const path = `${COLLECTIONS.TICKETS}/${normalized.id}`;
  try {
    await ensureAdminFirebaseSession();
    await setDoc(doc(db, COLLECTIONS.TICKETS, normalized.id), sanitizeForFirestore(normalized));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCategoryDoc(category: EventCategory): Promise<void> {
  return saveDocument(COLLECTIONS.CATEGORIES, category, true);
}

export async function saveHeroBannerDoc(banner: HeroBanner): Promise<void> {
  return saveDocument(COLLECTIONS.HERO_BANNERS, banner, true);
}

export async function saveTicketPackageDoc(pkg: TicketPackage): Promise<void> {
  return saveDocument(COLLECTIONS.TICKET_PACKAGES, pkg, true);
}

export async function saveConcertDoc(concert: Concert): Promise<void> {
  return saveDocument(COLLECTIONS.CONCERTS, concert, true);
}

export async function savePremiumPackageDoc(pkg: PremiumPackage): Promise<void> {
  return saveDocument(COLLECTIONS.PREMIUM_PACKAGES, pkg, true);
}

export async function saveDiscountDoc(discount: DiscountCode): Promise<void> {
  return saveDocument(COLLECTIONS.DISCOUNTS, discount, true);
}

export async function saveOrderDoc(order: Order): Promise<void> {
  return saveDocument(COLLECTIONS.ORDERS, order, false);
}

export async function saveEmailJobDoc(job: EmailJob): Promise<void> {
  return saveDocument(COLLECTIONS.EMAIL_JOBS, job, false);
}

export async function saveLedgerEntryDoc(entry: InventoryMutation): Promise<void> {
  return saveDocument(COLLECTIONS.INVENTORY_LEDGER, entry, false);
}

export async function saveAuditLogDoc(log: AuditLog): Promise<void> {
  return saveDocument(COLLECTIONS.AUDIT_LOGS, log, false);
}

export async function saveReservationDoc(reservation: BookingReservation): Promise<void> {
  return saveDocument(COLLECTIONS.RESERVATIONS, reservation, false);
}


