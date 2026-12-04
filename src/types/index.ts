export type CurrencyCode = 'USD';

export type EventTypeKind =
  | 'motorsport'
  | 'concert'
  | 'festival'
  | 'sports'
  | 'entertainment'
  | 'conference'
  | 'exhibition'
  | 'other';

export const EVENT_TYPE_LABELS: Record<EventTypeKind, string> = {
  motorsport: 'Formula 1 & Motorsports',
  concert: 'Concerts & Live Music',
  festival: 'Music Festivals',
  sports: 'Sports Events',
  entertainment: 'Entertainment Shows',
  conference: 'Conferences & Summits',
  exhibition: 'Exhibitions & Expos',
  other: 'Custom Event Category',
};

export interface GrandPrixEvent {
  id: string;
  slug: string;
  name: string;
  officialTitle: string; // Also serves as Event Subtitle
  subtitle?: string;
  eventType?: EventTypeKind;
  categoryId?: string;
  categoryName?: string;
  shortDescription?: string;
  description: string; // Full description
  organizer?: string;
  circuit: string; // Venue name
  venueName?: string;
  location: string; // City
  city?: string;
  country: string;
  countryCode: string;
  flag: string;
  fullAddress?: string;
  googleMapsUrl?: string;
  dates: string;
  startDate: string;
  endDate: string;
  startTime?: string;
  endTime?: string;
  round?: number;
  season: number;
  timezone: string;
  // Independent Event Media (Never auto-reused across unrelated sections)
  thumbnailImage?: string;
  listingImage?: string;
  detailBannerImage?: string;
  banner: string;
  galleryImages?: string[];
  circuitMapSvg?: string;
  status: 'published' | 'draft' | 'archived';
  startingPrice: number;
  featured: boolean;
  displayOrder?: number;
  createdAt?: string;
  updatedAt?: string;
  // Optional Motorsport-only circuit telemetry (hidden for non-motorsport events)
  lapDistance?: string;
  numberOfLaps?: number;
  raceDistance?: string;
  lapRecord?: {
    time: string;
    driver: string;
    year: number;
  };
  schedule: {
    day: string;
    date: string;
    sessions: {
      name: string;
      time: string;
      type: 'practice' | 'qualifying' | 'sprint' | 'race' | 'concert' | 'support' | (string & {});
    }[];
  }[];
}

export interface HeroBanner {
  id: string;
  title: string;
  subtitle?: string;
  promotionalText?: string;
  ctaLabel: string;
  ctaDestination: string;
  associatedEventId?: string;
  desktopImage: string;
  mobileImage?: string;
  displayOrder: number;
  enabled: boolean;
  startDate?: string;
  endDate?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TicketPackage {
  id: string;
  eventId?: string; // Optional: empty/all or linked to a specific event
  name: string;
  tier?: string;
  description: string;
  imageUrl?: string;
  price: number;
  features: string[];
  benefits: string[];
  availableQuantity: number;
  status: 'available' | 'low_inventory' | 'sold_out' | 'active' | 'inactive';
  displayOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export type TicketCategory =
  | 'general_admission'
  | 'grandstand'
  | 'weekend_bundle'
  | 'vip_hospitality'
  | 'concert'
  | (string & {});

export type RaceDayOption =
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday'
  | 'Weekend Pass'
  | '3-Day Package'
  | 'Single-Day Pass'
  | 'Multi-Day Pass'
  | 'Full Event Pass'
  | (string & {});

export const DEFAULT_RACE_DAY_OPTIONS: string[] = [
  '3-Day Package',
  'Weekend Pass',
  'Single-Day Pass',
  'Multi-Day Pass',
  'Sunday',
  'Saturday',
  'Friday',
  'Thursday',
];

export interface MotorsportTicketDetails {
  raceWeekendDay?: string; // Thursday, Friday, Saturday, Sunday, 3-Day Package
  sessionType?: string; // Practice, Qualifying, Sprint, Main Race, Full Weekend
  grandstand?: string;
  seatingSection?: string;
  seatInformation?: string;
  seatInfo?: string;
  hospitalityAccess?: string;
  paddockAccess?: string;
  packageInclusions?: string;
}

export interface ConcertTicketDetails {
  performanceDate?: string;
  performanceTime?: string;
  seatingMode?: string; // Standing, Seated, Reserved Seating, Floor / Golden Circle
  accessTier?: string; // General Admission, VIP Access, Front Row, Backstage
  seatingSection?: string;
  ageRestrictions?: string;
  entryInformation?: string;
  artistInfo?: string;
  packageInclusions?: string;
}

export interface FestivalTicketDetails {
  festivalDay?: string;
  passDuration?: string; // Single-Day Pass, Multi-Day Pass, Full Weekend Pass
  passTier?: string; // General Admission, VIP Pass, Weekend Pass, Artist Lounge
  campingAccess?: string;
  fastTrackEntry?: string;
  packageInclusions?: string;
}

export interface SportsTicketDetails {
  matchDate?: string;
  matchTime?: string;
  homeTeam?: string;
  awayTeam?: string;
  competition?: string;
  seatingCategory?: string;
  stand?: string;
  section?: string;
  row?: string;
  seatNumber?: string;
  hospitalityPackage?: string;
}

export interface CustomTicketAttribute {
  label: string;
  value: string;
}

export type SeatInventoryStatus = 'available' | 'held' | 'sold' | 'disabled';

export interface SeatInventoryItem {
  id: string;
  blockId: string;
  blockName: string;
  grandstand: string;
  section: string;
  row?: string;
  seatNumber: string;
  numericSeat?: number;
  sequenceIndex: number;
  status: SeatInventoryStatus;
  reservationId?: string;
  reservationReference?: string;
  holdExpiresAt?: string;
  orderId?: string;
  orderNumber?: string;
  customerEmail?: string;
  allocatedAt?: string;
}

export interface SeatBlock {
  id: string;
  name: string;
  grandstand: string;
  section: string;
  row?: string;
  displayOrder: number;
  seats: SeatInventoryItem[];
}

export interface SeatAllocationRules {
  /** When false (default), requested seats must fit contiguously inside a single block. */
  allowSplitAcrossBlocks: boolean;
  /** Optional preference to pick exact-size contiguous blocks before larger blocks. */
  preferExactBlockFit?: boolean;
}

export interface AllocatedSeatRecord {
  seatId: string;
  blockId: string;
  blockName: string;
  grandstand: string;
  section: string;
  row?: string;
  seatNumber: string;
}

export interface TicketSeatAvailabilitySummary {
  hasConfiguredSeatBlocks: boolean;
  isGeneralAdmission: boolean;
  totalSeats: number;
  availableSeats: number;
  heldSeats: number;
  soldSeats: number;
  disabledSeats: number;
  availableGroupSizes: number[];
  groupBreakdownLabel: string;
  maxTogetherQuantity: number;
  maxAllocatableQuantity: number;
  validQuantities: number[];
  togetherQuantities: number[];
  sectionBreakdown: {
    section: string;
    grandstand: string;
    total: number;
    available: number;
    held: number;
    sold: number;
    disabled: number;
    groupSizes: number[];
  }[];
}

export interface TicketType {
  id: string;
  eventId: string;
  eventType?: EventTypeKind;
  category: TicketCategory;
  ticketType?: string; // Standard, General Admission, VIP, Gold, Platinum, Hospitality, Single-Day, Multi-Day
  raceDay: RaceDayOption;
  name: string;
  section: string;
  shortDescription?: string;
  description: string; // Full description
  price: number;
  originalPrice?: number;
  fee: number;
  capacity: number;
  availableQuantity: number;
  features: string[];
  benefits?: string[];
  accessInfo?: string;
  entryConditions?: string;
  termsAndConditions?: string;
  isAssignedSeating: boolean;
  deliveryType: 'instant_eticket' | 'official_transfer' | 'mobile_pass' | 'mobile_qr' | 'vip_credential_pickup';
  status: 'available' | 'low_inventory' | 'sold_out';
  maxPerOrder: number;
  // Independent Ticket Media (Never inherits event banner automatically)
  imageUrl?: string; // Cover image
  coverImage?: string;
  packageImage?: string;
  galleryImages?: string[];
  // Optional Package Configuration
  packageId?: string;
  packageName?: string;
  packageDescription?: string;
  // Sale Schedule & Display Order
  saleStartDate?: string;
  saleEndDate?: string;
  displayOrder?: number;
  // VAT Configuration
  vatIncluded?: boolean;
  vatRate?: number;
  // Category-Specific Dynamic Fields
  motorsportDetails?: MotorsportTicketDetails;
  concertDetails?: ConcertTicketDetails;
  festivalDetails?: FestivalTicketDetails;
  sportsDetails?: SportsTicketDetails;
  customAttributes?: CustomTicketAttribute[];
  // Admin-Managed Seat Blocks & Automatic Allocation Rules
  seatBlocks?: SeatBlock[];
  seatAllocationRules?: SeatAllocationRules;
  updatedAt?: string;
}

export interface Seat {
  id: string;
  sectionId: string;
  grandstandName: string;
  row: string;
  seatNumber: number;
  price: number;
  status: 'available' | 'held' | 'sold';
  isAccessible?: boolean;
}

export interface Concert {
  id: string;
  eventId: string;
  name: string;
  artist: string;
  venue: string;
  date: string;
  time: string;
  price: number;
  description: string;
  image: string;
  entryConditions: string;
  requiresRaceTicket: boolean;
  availableTickets: number;
}

export interface PremiumPackage {
  id: string;
  eventId: string;
  name: string;
  tier: 'Champions Club' | 'Paddock Club™' | 'Turn 1 Lounge' | 'Pit Lane Walk' | 'Superyacht VIP' | 'Shams VIP Suite' | (string & {});
  price: number;
  description: string;
  image: string;
  inclusions: string[];
  daysIncluded: string;
  availableQuantity: number;
}

export interface CartItem {
  id: string;
  eventId: string;
  eventName: string;
  circuit: string;
  dates: string;
  ticketTypeId: string;
  ticketName: string;
  category: TicketCategory;
  raceDay: RaceDayOption;
  section: string;
  seatDetails?: {
    grandstand: string;
    row: string;
    seatNumber: number;
  };
  /** Internal record of automatically allocated seat IDs (never manually selected by customer) */
  allocatedSeatIds?: string[];
  allocatedSeats?: AllocatedSeatRecord[];
  unitPrice: number;
  fee: number;
  vatIncluded?: boolean;
  vatRate?: number;
  quantity: number;
  isAddon?: boolean;
  parentTicketId?: string;
}

export type OrderStatus =
  | 'draft'
  | 'pending_payment'
  | 'paid'
  | 'confirmed'
  | 'partially_refunded'
  | 'refunded'
  | 'cancelled'
  | 'payment_failed'
  | 'expired';

export interface IssuedTicket {
  id: string;
  ticketNumber: string; // Format: MST-[CIRCUIT/CODE]-[8_CHAR_ALPHANUMERIC]
  orderId: string;
  orderNumber?: string;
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
  issuedAt?: string;
  voidReason?: string;
  downloadUrl?: string;
}

export interface InventoryMutation {
  id: string;
  timestamp: string;
  type: 'RESERVATION_CREATED' | 'PAYMENT_CONFIRMED_DEDUCTED' | 'RESERVATION_EXPIRED_RELEASED' | 'REFUND_RESTOCKED' | 'ADMIN_VOIDED' | 'ADMIN_ADJUSTED';
  ticketTypeId: string;
  ticketName: string;
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  referenceId: string;
  notes: string;
}

export interface BookingReservation {
  id: string;
  reservationReference: string;
  customerId: string;
  customerEmail?: string;
  eventId: string;
  items: CartItem[];
  total: number;
  currency: CurrencyCode;
  status: 'active' | 'confirmed' | 'expired' | 'released';
  createdAt: string;
  expiresAt: string;
}

export interface Order {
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
  items: CartItem[];
  subtotal: number;
  serviceFee: number;
  tax: number;
  discount: number;
  discountCode?: string;
  total: number;
  currency: CurrencyCode;
  status: OrderStatus;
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
  claimedAt?: string;
  claimedByUid?: string;
  tickets: IssuedTicket[];
}

export interface GuestOrderRef {
  orderId: string;
  orderNumber: string;
  eventName: string;
  createdAt: string;
}

export interface LivePurchaseFeedItem {
  id: string;
  anonymizedName: string;
  itemLabel: string;
  purchasedAt: string;
  isDemo?: boolean;
}

export interface DiscountCode {
  id: string;
  code: string;
  discountPercent?: number;
  discountAmount?: number;
  minSpend: number;
  maxUsage: number;
  usedCount: number;
  validUntil: string;
  active: boolean;
}

export interface EventCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  eventType?: EventTypeKind;
  icon?: string;
  badgeColor?: string;
  ticketCount?: number;
  raceDayOptions?: string[];
  visibleOnHomepage?: boolean;
  displayOrder?: number;
}

export interface EmailJob {
  id: string;
  orderId?: string;
  recipientEmail: string;
  recipientName: string;
  template: 'order_confirmation' | 'ticket_delivery' | 'payment_receipt' | 'refund_notification' | 'custom_announcement' | 'customer_support' | 'race_schedule_update';
  subject: string;
  bodyText?: string;
  status: 'delivered' | 'pending' | 'failed';
  sentAt: string;
  errorReason?: string;
  retryCount?: number;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetRecord: string;
  timestamp: string;
  changeSummary: string;
}

export type UserRole = 'customer' | 'support_agent' | 'inventory_manager' | 'admin';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  phone?: string;
  country?: string;
  avatarUrl?: string;
  isAuthenticated?: boolean;
  emailVerified?: boolean;
  authProvider?: 'guest' | 'password' | 'google';
}

