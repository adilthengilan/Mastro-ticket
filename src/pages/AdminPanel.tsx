import React, { useState, useEffect } from 'react';
import { useStore } from '../services/store';
import {
  GrandPrixEvent,
  TicketType,
  EventCategory,
  Order,
  EmailJob,
  TicketCategory,
  RaceDayOption,
  DEFAULT_RACE_DAY_OPTIONS,
  EventTypeKind,
  EVENT_TYPE_LABELS,
  HeroBanner,
  TicketPackage,
  MotorsportTicketDetails,
  ConcertTicketDetails,
  FestivalTicketDetails,
  SportsTicketDetails,
  CustomTicketAttribute,
} from '../types';
import { AdminSeatInventoryManager } from '../components/AdminSeatInventoryManager';
import {
  computeTicketSeatSummary,
  buildSeatBlocksFromPattern,
  createSeatBlockFromSeatNumbers,
  parseSeatNumbersInput,
  indexToBlockLabel,
  syncTicketCountsFromSeatBlocks,
  hasActiveSeatBlocks,
  getTicketFlags,
  applyTicketFlags,
  isInternalFlagAttribute,
  TicketAdminFlags,
} from '../services/seatAllocationEngine';
import { auth } from '../firebase';
import {
  uploadImageToCloudinary,
  checkCloudinaryStatus,
  CloudinaryFolder,
  checkAdminAuthStatus,
  claimAdminCredentialsOnServer,
  loginAdminWithServer,
  exchangeFirebaseTokenForAdminSession,
  logoutAdminServerSession,
  getInMemoryAdminToken,
  getInMemoryAdminEmail,
} from '../services/cloudinaryService';
import {
  LayoutDashboard,
  Calendar,
  Ticket,
  ShoppingBag,
  Mail,
  Tag,
  History,
  ShieldCheck,
  Search,
  CheckCircle2,
  TrendingUp,
  DollarSign,
  Users,
  Plus,
  Trash2,
  Edit2,
  Eye,
  Send,
  X,
  Lock,
  LogOut,
  ExternalLink,
  Layers,
  Database,
  Play,
  AlertTriangle,
  RefreshCw,
  Printer,
  Upload,
  Loader2,
  Image as ImageIcon,
  Sparkles,
  Package,
  ArrowUp,
  ArrowDown,
  Flag,
} from 'lucide-react';

export type AdminTabKey =
  | 'dashboard'
  | 'events'
  | 'categories'
  | 'tickets'
  | 'packages'
  | 'hero_banners'
  | 'media'
  | 'customers'
  | 'orders'
  | 'ledger'
  | 'discounts'
  | 'emails'
  | 'audit'
  | 'system';

interface AdminPanelProps {
  navigate: (path: string) => void;
  initialTab?: AdminTabKey;
  initialOrderId?: string;
}

const createEmptyEventForm = (): Omit<GrandPrixEvent, 'id' | 'slug'> & { slug: string } => ({
  name: '',
  slug: '',
  subtitle: '',
  officialTitle: '',
  eventType: 'motorsport',
  categoryId: '',
  categoryName: 'Formula 1 & Motorsports',
  shortDescription: '',
  description: '',
  organizer: '',
  circuit: '',
  venueName: '',
  location: '',
  city: '',
  country: '',
  countryCode: '',
  flag: '🏁',
  fullAddress: '',
  googleMapsUrl: '',
  dates: '',
  startDate: '',
  endDate: '',
  startTime: '',
  endTime: '',
  season: new Date().getFullYear(),
  timezone: 'UTC',
  banner: '',
  thumbnailImage: '',
  listingImage: '',
  detailBannerImage: '',
  galleryImages: [],
  circuitMapSvg: '',
  status: 'published',
  startingPrice: 0,
  featured: false,
  displayOrder: 1,
  lapDistance: '',
  numberOfLaps: 0,
  raceDistance: '',
  lapRecord: {
    time: '',
    driver: '',
    year: new Date().getFullYear(),
  },
  schedule: [],
});

interface TicketFormState {
  name: string;
  eventId: string;
  category: TicketCategory;
  ticketType: string;
  raceDay: RaceDayOption;
  section: string;
  shortDescription: string;
  description: string;
  price: number;
  originalPrice: number;
  fee: number;
  vatIncluded: boolean;
  vatRate: number;
  capacity: number;
  availableQuantity: number;
  maxPerOrder: number;
  features: string[];
  benefits: string[];
  accessInfo: string;
  entryConditions: string;
  termsAndConditions: string;
  saleStartDate: string;
  saleEndDate: string;
  displayOrder: number;
  isAssignedSeating: boolean;
  deliveryType: 'instant_eticket' | 'mobile_qr' | 'vip_credential_pickup';
  status: 'available' | 'low_inventory' | 'sold_out';
  imageUrl: string;
  coverImage: string;
  packageImage: string;
  galleryImages: string[];
  packageId: string;
  packageName: string;
  packageDescription: string;
  eventType: EventTypeKind;
  motorsportDetails: MotorsportTicketDetails;
  concertDetails: ConcertTicketDetails;
  festivalDetails: FestivalTicketDetails;
  sportsDetails: SportsTicketDetails;
  customAttributes: CustomTicketAttribute[];
}

const createEmptyTicketForm = (defaultEventId = '', defaultEventType: EventTypeKind = 'motorsport'): TicketFormState => ({
  name: '',
  eventId: defaultEventId,
  category: 'grandstand',
  ticketType: 'Standard',
  raceDay: '3-Day Package',
  section: '',
  shortDescription: '',
  description: '',
  price: 0,
  originalPrice: 0,
  fee: 0,
  vatIncluded: true,
  vatRate: 5,
  capacity: 100,
  availableQuantity: 100,
  maxPerOrder: 8,
  features: [],
  benefits: [],
  accessInfo: '',
  entryConditions: '',
  termsAndConditions: '',
  saleStartDate: '',
  saleEndDate: '',
  displayOrder: 1,
  isAssignedSeating: true,
  deliveryType: 'instant_eticket',
  status: 'available',
  imageUrl: '',
  coverImage: '',
  packageImage: '',
  galleryImages: [],
  packageId: '',
  packageName: '',
  packageDescription: '',
  eventType: defaultEventType,
  motorsportDetails: {
    raceWeekendDay: '',
    sessionType: '',
    grandstand: '',
    seatingSection: '',
    seatInformation: '',
    hospitalityAccess: '',
    paddockAccess: '',
    packageInclusions: '',
  },
  concertDetails: {
    performanceDate: '',
    performanceTime: '',
    seatingMode: 'seated',
    accessTier: 'general_admission',
    seatingSection: '',
    ageRestrictions: '',
    entryInformation: '',
    artistInfo: '',
    packageInclusions: '',
  },
  festivalDetails: {
    festivalDay: '',
    passDuration: 'multi_day',
    passTier: 'general_admission',
    campingAccess: '',
    fastTrackEntry: '',
    packageInclusions: '',
  },
  sportsDetails: {
    matchDate: '',
    matchTime: '',
    homeTeam: '',
    awayTeam: '',
    competition: '',
    seatingCategory: '',
    stand: '',
    section: '',
    row: '',
    seatNumber: '',
    hospitalityPackage: '',
  },
  customAttributes: [],
});

const createEmptyHeroBannerForm = (): Omit<HeroBanner, 'id'> => ({
  title: '',
  subtitle: '',
  promotionalText: '',
  ctaLabel: 'Explore Tickets',
  ctaDestination: '/events',
  associatedEventId: '',
  desktopImage: '',
  mobileImage: '',
  displayOrder: 1,
  enabled: true,
  startDate: '',
  endDate: '',
});

const createEmptyPackageForm = (defaultEventId = ''): Omit<TicketPackage, 'id'> => ({
  name: '',
  eventId: defaultEventId,
  tier: 'VIP',
  description: '',
  imageUrl: '',
  price: 0,
  features: [],
  benefits: [],
  availableQuantity: 50,
  status: 'active',
  displayOrder: 1,
});

export const AdminPanel: React.FC<AdminPanelProps> = ({ navigate, initialTab = 'dashboard', initialOrderId }) => {
  const {
    events,
    tickets,
    categories,
    heroBanners,
    ticketPackages,
    raceDayOptions,
    orders,
    discounts,
    emailJobs,
    auditLogs,
    inventoryLedger,
    formatPrice,
    isFirebaseAdmin,
    firebaseAuthEmail,
    signInAdminWithGoogle,
    loginWithEmail,
    registerWithEmail,
    logoutUser,
    updateEvent,
    createEvent,
    deleteEvent,
    updateTicket,
    createTicket,
    deleteTicket,
    voidTicket,
    reissueTicket,
    retryEmailJob,
    addCategory,
    updateCategory,
    deleteCategory,
    createHeroBanner,
    updateHeroBanner,
    deleteHeroBanner,
    toggleHeroBannerEnabled,
    createTicketPackage,
    updateTicketPackage,
    deleteTicketPackage,
    updateRaceDayOptions,
    sendCustomEmail,
    refundOrder,
    resendConfirmationEmail,
    reconcileStripeOrders,
    createDiscountCode,
    toggleDiscountActive
  } = useStore();
  const [isReconcilingStripe, setIsReconcilingStripe] = useState(false);

  // Authentication State (held strictly in memory — never in localStorage)
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => {
    return Boolean(getInMemoryAdminToken());
  });
  const [requiresServerClaim, setRequiresServerClaim] = useState<boolean>(false);
  const [activeAdminEmail, setActiveAdminEmail] = useState<string | null>(() => getInMemoryAdminEmail());
  const [loginUsername, setLoginUsername] = useState('adminWebapp@mastrotickets.co');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isEmailAuthBusy, setIsEmailAuthBusy] = useState(false);
  const [isGoogleAuthBusy, setIsGoogleAuthBusy] = useState(false);

  // Cloudinary Upload State
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [cloudinaryReady, setCloudinaryReady] = useState<boolean | null>(null);

  useEffect(() => {
    checkCloudinaryStatus()
      .then((res) => setCloudinaryReady(res.configured))
      .catch(() => setCloudinaryReady(false));

    checkAdminAuthStatus()
      .then((status) => {
        setRequiresServerClaim(status.requiresClaim);
        if (status.defaultEmail) {
          setLoginUsername((prev) => prev || status.defaultEmail);
        }
        if (status.authenticated) {
          setIsAdminAuthenticated(true);
          setActiveAdminEmail(status.adminEmail);
        }
      })
      .catch(() => {});
  }, []);

  // Sync verified Firebase Admin session with server-side Bearer session
  useEffect(() => {
    if (isFirebaseAdmin && auth.currentUser) {
      setIsAdminAuthenticated(true);
      setActiveAdminEmail(firebaseAuthEmail || auth.currentUser.email || null);
      if (!getInMemoryAdminToken()) {
        auth.currentUser
          .getIdToken()
          .then((idToken) => exchangeFirebaseTokenForAdminSession(idToken))
          .catch(() => {});
      }
    }
  }, [isFirebaseAdmin, firebaseAuthEmail]);

  const handleCloudinaryUpload = async (
    file: File | undefined,
    folder: CloudinaryFolder,
    fieldKey: string,
    onSuccess: (secureUrl: string) => void
  ) => {
    if (!file) return;
    setUploadingField(fieldKey);
    setUploadError(null);
    try {
      const result = await uploadImageToCloudinary(file, folder);
      onSuccess(result.url);
      showToast('Image uploaded and linked successfully.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Image upload failed.';
      setUploadError(message);
    } finally {
      setUploadingField(null);
    }
  };

  const syncFirebaseAdminAccount = async (email: string, password: string) => {
    const loginRes = await loginWithEmail(email, password);
    if (!loginRes.success && email.toLowerCase() === 'adminwebapp@mastrotickets.co') {
      await registerWithEmail({
        displayName: 'Mastro Operations Admin',
        email,
        password,
        country: 'Hungary',
      }).catch(() => {});
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const identifier = loginUsername.trim();

    if (!identifier.includes('@')) {
      setLoginError('Please enter a valid administrator email address (e.g. adminWebapp@mastrotickets.co).');
      return;
    }

    setIsEmailAuthBusy(true);
    try {
      if (requiresServerClaim) {
        const claimRes = await claimAdminCredentialsOnServer(identifier, loginPassword);
        if (claimRes.success) {
          await syncFirebaseAdminAccount(identifier, loginPassword);
          setRequiresServerClaim(false);
          setActiveAdminEmail(claimRes.adminEmail || identifier);
          setIsAdminAuthenticated(true);
          setLoginPassword('');
          showToast(claimRes.message);
          return;
        }
        setLoginError(claimRes.message);
        return;
      }

      const serverLogin = await loginAdminWithServer(identifier, loginPassword);
      if (serverLogin.success) {
        await syncFirebaseAdminAccount(identifier, loginPassword);
        setActiveAdminEmail(serverLogin.adminEmail || identifier);
        setIsAdminAuthenticated(true);
        setLoginPassword('');
        showToast(serverLogin.message);
        return;
      }

      if (serverLogin.requiresClaim) {
        setRequiresServerClaim(true);
        setLoginError(serverLogin.message);
        return;
      }

      const fbRes = await loginWithEmail(identifier, loginPassword);
      if (fbRes.success && auth.currentUser) {
        const idToken = await auth.currentUser.getIdToken();
        const exchange = await exchangeFirebaseTokenForAdminSession(idToken);
        if (exchange.success) {
          setActiveAdminEmail(exchange.adminEmail || identifier);
          setIsAdminAuthenticated(true);
          setLoginPassword('');
          showToast('Authenticated via verified Firebase Admin account.');
          return;
        }
      }

      setLoginError(serverLogin.message);
    } finally {
      setIsEmailAuthBusy(false);
    }
  };

  const handleAdminGoogleSignIn = async () => {
    setIsGoogleAuthBusy(true);
    setLoginError(null);
    try {
      const res = await signInAdminWithGoogle();
      if (res.success && auth.currentUser) {
        const idToken = await auth.currentUser.getIdToken();
        const exchange = await exchangeFirebaseTokenForAdminSession(idToken);
        if (exchange.success) {
          setActiveAdminEmail(exchange.adminEmail || auth.currentUser.email || null);
          setIsAdminAuthenticated(true);
          showToast(res.message);
          return;
        }
        setLoginError('This Google account is not authorized for admin operations.');
        return;
      }
      setLoginError(res.message);
    } finally {
      setIsGoogleAuthBusy(false);
    }
  };

  const handleAdminLogout = () => {
    setIsAdminAuthenticated(false);
    setActiveAdminEmail(null);
    setLoginPassword('');
    void logoutAdminServerSession();
    logoutUser();
    showToast('Signed out of Admin Panel.');
  };

  const [activeTab, setActiveTab] = useState<AdminTabKey>(initialTab);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Dashboard Aggregates
  const totalGrossSales = orders.reduce(
    (acc, o) => (o.status !== 'refunded' ? acc + o.total : acc),
    0
  );
  const totalOrdersCount = orders.length;
  const ticketsSoldCount = orders
    .filter((o) => o.status !== 'refunded')
    .reduce((acc, o) => acc + o.tickets.length, 0);
  const totalInventoryRemaining = tickets.reduce((acc, t) => acc + t.availableQuantity, 0);

  // Modals state
  const [editingEvent, setEditingEvent] = useState<GrandPrixEvent | null>(null);
  const [isAddingEvent, setIsAddingEvent] = useState(false);
  const [editingTicket, setEditingTicket] = useState<TicketType | null>(null);
  const [isAddingTicket, setIsAddingTicket] = useState(false);
  const [editingCategory, setEditingCategory] = useState<EventCategory | null>(null);
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [isAddingHeroBanner, setIsAddingHeroBanner] = useState(false);
  const [editingHeroBanner, setEditingHeroBanner] = useState<HeroBanner | null>(null);
  const [isAddingPackage, setIsAddingPackage] = useState(false);
  const [editingPackage, setEditingPackage] = useState<TicketPackage | null>(null);
  const [isComposingEmail, setIsComposingEmail] = useState(false);
  const [selectedOrderDetails, setSelectedOrderDetails] = useState<Order | null>(null);
  const [selectedEventDetails, setSelectedEventDetails] = useState<GrandPrixEvent | null>(null);

  // Dynamic input helpers for features, benefits, gallery images, and custom attributes
  const [newFeatureInput, setNewFeatureInput] = useState('');
  const [newBenefitInput, setNewBenefitInput] = useState('');
  const [editFeatureInput, setEditFeatureInput] = useState('');
  const [editBenefitInput, setEditBenefitInput] = useState('');
  const [newPkgFeatureInput, setNewPkgFeatureInput] = useState('');
  const [newPkgBenefitInput, setNewPkgBenefitInput] = useState('');
  const [editPkgFeatureInput, setEditPkgFeatureInput] = useState('');
  const [editPkgBenefitInput, setEditPkgBenefitInput] = useState('');
  const [newEventGalleryUrl, setNewEventGalleryUrl] = useState('');
  const [editEventGalleryUrl, setEditEventGalleryUrl] = useState('');
  const [newTicketGalleryUrl, setNewTicketGalleryUrl] = useState('');
  const [editTicketGalleryUrl, setEditTicketGalleryUrl] = useState('');

  // Local uploaded files list for Media Management tab
  const [localMediaFiles, setLocalMediaFiles] = useState<
    { name: string; url: string; size: number; uploadedAt: string }[]
  >([]);

  const refreshMediaGallery = () => {
    fetch('/api/uploads/list')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data?.files)) {
          setLocalMediaFiles(data.files);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (activeTab === 'media') {
      refreshMediaGallery();
    }
  }, [activeTab]);

  // Sync initialOrderId if provided
  useEffect(() => {
    if (initialOrderId) {
      const match = orders.find((o) => o.id === initialOrderId || o.orderNumber === initialOrderId);
      if (match) {
        setSelectedOrderDetails(match);
        setActiveTab('orders');
      }
    }
  }, [initialOrderId, orders]);

  // Filter & Search states
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketEventFilter, setTicketEventFilter] = useState('all');
  const [ticketCategoryFilter, setTicketCategoryFilter] = useState('all');
  const [ticketStatusFilter, setTicketStatusFilter] = useState<'all' | 'available' | 'low_inventory' | 'sold_out'>('all');
  const [ticketSortBy, setTicketSortBy] = useState<
    'display_order' | 'price_asc' | 'price_desc' | 'stock_desc' | 'stock_asc' | 'name_asc'
  >('display_order');
  const [isRearrangingTickets, setIsRearrangingTickets] = useState(false);
  const [ticketSubTab, setTicketSubTab] = useState<'catalog' | 'seat_inventory' | 'issued_passes'>('catalog');
  const [seatInventoryTicketId, setSeatInventoryTicketId] = useState<string>('');
  const [initialSeatBlockPattern, setInitialSeatBlockPattern] = useState<string>('');
  const [isSavingTicketModal, setIsSavingTicketModal] = useState<boolean>(false);
  const [editTicketPatternInput, setEditTicketPatternInput] = useState<string>('2 + 2 + 4 + 2');
  const [editTicketNewBlockName, setEditTicketNewBlockName] = useState<string>('');
  const [editTicketNewBlockRow, setEditTicketNewBlockRow] = useState<string>('Row A');
  const [editTicketNewBlockSeats, setEditTicketNewBlockSeats] = useState<string>('1, 2');
  const [inlineEditTicketId, setInlineEditTicketId] = useState<string | null>(null);
  const [inlineEditName, setInlineEditName] = useState<string>('');
  const [inlineEditSection, setInlineEditSection] = useState<string>('');
  const [inlineEditDisplayOrder, setInlineEditDisplayOrder] = useState<number>(1);
  const [inlineEditStatus, setInlineEditStatus] = useState<'available' | 'low_inventory' | 'sold_out'>('available');
  const [inlineEditPrice, setInlineEditPrice] = useState<number>(0);
  const [inlineEditAvailQty, setInlineEditAvailQty] = useState<number>(0);
  const [inlineEditCapacity, setInlineEditCapacity] = useState<number>(0);
  const [isSavingInlineTicketId, setIsSavingInlineTicketId] = useState<string | null>(null);

  const [eventSearch, setEventSearch] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState<string>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [customerSearch, setCustomerSearch] = useState('');

  // New Event Form State (Strictly empty/neutral — no hardcoded event defaults)
  const [eventForm, setEventForm] = useState(() => createEmptyEventForm());

  // New Ticket Form State (Strictly empty/neutral — no hardcoded Abu Dhabi GP defaults)
  const [ticketForm, setTicketForm] = useState<TicketFormState>(() =>
    createEmptyTicketForm(events[0]?.id || '', events[0]?.eventType || 'motorsport')
  );

  // Hero Banner Form State
  const [heroBannerForm, setHeroBannerForm] = useState<Omit<HeroBanner, 'id'>>(() =>
    createEmptyHeroBannerForm()
  );

  // Ticket Package Form State
  const [packageForm, setPackageForm] = useState<Omit<TicketPackage, 'id'>>(() =>
    createEmptyPackageForm(events[0]?.id || '')
  );

  // Category Form State
  const [categoryForm, setCategoryForm] = useState<{
    name: string;
    slug: string;
    description: string;
    badgeColor: string;
    eventType: EventTypeKind;
    visibleOnHomepage: boolean;
    displayOrder: number;
    raceDayOptions: string[];
  }>({
    name: '',
    slug: '',
    description: '',
    badgeColor: '#0B1F3A',
    eventType: 'motorsport',
    visibleOnHomepage: true,
    displayOrder: 1,
    raceDayOptions: [...raceDayOptions],
  });
  const [newCategoryRaceDayInput, setNewCategoryRaceDayInput] = useState('');
  const [editCategoryRaceDayInput, setEditCategoryRaceDayInput] = useState('');
  const [globalRaceDayInput, setGlobalRaceDayInput] = useState('');
  const [editingGlobalRaceDayIdx, setEditingGlobalRaceDayIdx] = useState<number | null>(null);
  const [editingGlobalRaceDayValue, setEditingGlobalRaceDayValue] = useState('');

  const getRaceDayOptionsForCategory = (categorySlug?: string): string[] => {
    const matched = categories.find((c) => c.slug === categorySlug);
    if (matched && Array.isArray(matched.raceDayOptions) && matched.raceDayOptions.length > 0) {
      return matched.raceDayOptions;
    }
    return raceDayOptions.length > 0 ? raceDayOptions : DEFAULT_RACE_DAY_OPTIONS;
  };

  // Email Writing Form State
  const [emailForm, setEmailForm] = useState({
    recipientEmail: '',
    recipientName: '',
    template: 'custom_announcement' as EmailJob['template'],
    subject: '',
    bodyText: ''
  });

  // Discount Code Form State
  const [isAddingDiscount, setIsAddingDiscount] = useState(false);
  const [discountForm, setDiscountForm] = useState({
    code: '',
    discountPercent: 10,
    discountAmount: 0,
    minSpend: 200,
    maxUsage: 100,
    validUntil: '2026-12-31',
    active: true
  });

  // Keep default eventId synced when events load from Firestore
  useEffect(() => {
    if (!ticketForm.eventId && events.length > 0) {
      setTicketForm((prev) => ({
        ...prev,
        eventId: events[0].id,
        eventType: events[0].eventType || 'motorsport',
      }));
    }
  }, [events, ticketForm.eventId]);

  // Handle Save Event
  const handleSaveEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingField) return;
    if (editingEvent) {
      const hasBlob =
        editingEvent.banner?.startsWith('blob:') ||
        editingEvent.thumbnailImage?.startsWith('blob:') ||
        editingEvent.listingImage?.startsWith('blob:') ||
        editingEvent.detailBannerImage?.startsWith('blob:') ||
        editingEvent.circuitMapSvg?.startsWith('blob:');
      if (hasBlob) {
        setUploadError('Please wait for the image upload to finish before saving.');
        return;
      }
      const venueResolved = (editingEvent.venueName || editingEvent.circuit || '').trim();
      const cityResolved = (editingEvent.city || editingEvent.location || '').trim();
      const detailBannerResolved = (editingEvent.detailBannerImage || editingEvent.banner || '').trim();
      updateEvent({
        ...editingEvent,
        venueName: venueResolved,
        circuit: venueResolved,
        city: cityResolved,
        location: cityResolved,
        subtitle: editingEvent.subtitle || editingEvent.officialTitle || '',
        officialTitle: editingEvent.subtitle || editingEvent.officialTitle || editingEvent.name,
        detailBannerImage: detailBannerResolved,
        banner: detailBannerResolved,
      });
      setEditingEvent(null);
      setUploadError(null);
      showToast(`Event "${editingEvent.name}" updated and saved.`);
    }
  };

  const handleCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingField || !eventForm.name.trim()) return;
    const hasBlob =
      eventForm.banner?.startsWith('blob:') ||
      eventForm.thumbnailImage?.startsWith('blob:') ||
      eventForm.listingImage?.startsWith('blob:') ||
      eventForm.detailBannerImage?.startsWith('blob:') ||
      eventForm.circuitMapSvg?.startsWith('blob:');
    if (hasBlob) {
      setUploadError('Please wait for the image upload to finish before saving.');
      return;
    }
    const venueResolved = (eventForm.venueName || eventForm.circuit || '').trim();
    const cityResolved = (eventForm.city || eventForm.location || '').trim();
    const detailBannerResolved = (eventForm.detailBannerImage || eventForm.banner || '').trim();
    const datesResolved =
      eventForm.dates.trim() ||
      (eventForm.startDate && eventForm.endDate
        ? `${eventForm.startDate} - ${eventForm.endDate}`
        : eventForm.startDate || 'Dates TBA');

    createEvent({
      ...eventForm,
      venueName: venueResolved,
      circuit: venueResolved,
      city: cityResolved,
      location: cityResolved,
      dates: datesResolved,
      subtitle: eventForm.subtitle || eventForm.officialTitle || '',
      officialTitle: eventForm.subtitle || eventForm.officialTitle || eventForm.name,
      detailBannerImage: detailBannerResolved,
      banner: detailBannerResolved,
    });
    setIsAddingEvent(false);
    setUploadError(null);
    showToast(`Event "${eventForm.name}" created and saved.`);
    setEventForm(createEmptyEventForm());
  };

  const handleDeleteEvent = (id: string, name: string) => {
    const linkedTicketsCount = tickets.filter((t) => t.eventId === id).length;
    const msg =
      linkedTicketsCount > 0
        ? `Are you sure you want to delete event "${name}"? Its ${linkedTicketsCount} associated ticket(s) will also be removed.`
        : `Are you sure you want to delete event "${name}"?`;
    if (window.confirm(msg)) {
      deleteEvent(id);
      showToast(`Event "${name}" deleted.`);
    }
  };

  // Handle Save Ticket (Full Edit across all 3 sections)
  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingField || isSavingTicketModal) return;
    if (editingTicket) {
      if (
        editingTicket.imageUrl?.startsWith('blob:') ||
        editingTicket.coverImage?.startsWith('blob:') ||
        editingTicket.packageImage?.startsWith('blob:')
      ) {
        setUploadError('Please wait for the image upload to finish before saving.');
        return;
      }
      setIsSavingTicketModal(true);
      try {
        const coverResolved = (editingTicket.coverImage || editingTicket.imageUrl || '').trim();
        const saved = await updateTicket({
          ...editingTicket,
          coverImage: coverResolved,
          imageUrl: coverResolved,
          capacity: Math.max(
            Number(editingTicket.capacity) || 0,
            Number(editingTicket.availableQuantity) || 0
          ),
          availableQuantity: Math.max(0, Number(editingTicket.availableQuantity) || 0),
        });
        setEditingTicket(null);
        setUploadError(null);
        showToast(
          `Ticket "${saved.name}" saved ($${saved.price} · ${saved.availableQuantity}/${saved.capacity} seats).`
        );
      } catch (err: any) {
        setUploadError(`Failed to save ticket changes: ${err?.message || 'Unknown error'}`);
      } finally {
        setIsSavingTicketModal(false);
      }
    }
  };

  const handleStartInlineTicketEdit = (t: TicketType) => {
    const sum = computeTicketSeatSummary(t);
    const flags = getTicketFlags(t);
    setInlineEditTicketId(t.id);
    setInlineEditName(t.name || '');
    setInlineEditSection(t.section || '');
    setInlineEditDisplayOrder(Number(t.displayOrder) || 1);
    setInlineEditStatus(
      t.status === 'sold_out' || flags.outOfStock
        ? 'sold_out'
        : t.status === 'low_inventory' || flags.limitedTicketsOnly
          ? 'low_inventory'
          : 'available'
    );
    setInlineEditPrice(Number(t.price) || 0);
    setInlineEditAvailQty(sum.availableSeats);
    setInlineEditCapacity(Math.max(sum.totalSeats, Number(t.capacity) || 0));
  };

  const handleSaveInlineTicketEdit = async (t: TicketType) => {
    if (isSavingInlineTicketId) return;
    setIsSavingInlineTicketId(t.id);
    try {
      const nextAvail = Math.max(0, Math.round(Number(inlineEditAvailQty) || 0));
      const nextCap = Math.max(nextAvail, Math.round(Number(inlineEditCapacity) || nextAvail));
      const nextPrice = Math.max(0, Number(inlineEditPrice) || 0);
      const nextOrder = Math.max(1, Math.round(Number(inlineEditDisplayOrder) || 1));
      const withFlags = applyTicketFlags(
        {
          ...t,
          name: inlineEditName.trim() || t.name,
          section: inlineEditSection.trim() || t.section,
          displayOrder: nextOrder,
          price: nextPrice,
          availableQuantity: nextAvail,
          capacity: nextCap,
        },
        { statusOverride: inlineEditStatus }
      );
      const saved = await updateTicket(withFlags);
      setInlineEditTicketId(null);
      showToast(
        `Updated "${saved.name}": #${saved.displayOrder ?? nextOrder} · $${saved.price} · ${saved.availableQuantity}/${saved.capacity} (${saved.status}).`
      );
    } catch (err: any) {
      showToast(`Failed to update "${t.name}": ${err?.message || 'Unknown error'}`);
    } finally {
      setIsSavingInlineTicketId(null);
    }
  };

  const handleQuickToggleTicketFlag = async (
    t: TicketType,
    patch: Partial<TicketAdminFlags>,
    label?: string
  ) => {
    try {
      const updated = applyTicketFlags(t, patch);
      const saved = await updateTicket(updated);
      showToast(
        label
          ? `Updated "${saved.name}": ${label}.`
          : `Updated flags & status for "${saved.name}" (${saved.status}).`
      );
    } catch (err: any) {
      showToast(`Failed to update "${t.name}": ${err?.message || 'Unknown error'}`);
    }
  };

  const handleSetTicketDisplayOrder = async (t: TicketType, nextOrder: number) => {
    const cleanOrder = Math.max(1, Math.round(Number(nextOrder) || 1));
    try {
      const saved = await updateTicket({
        ...t,
        displayOrder: cleanOrder,
      });
      showToast(`Moved "${saved.name}" to position #${cleanOrder}.`);
    } catch (err: any) {
      showToast(`Failed to update display order: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleMoveTicketOrder = async (
    currentList: TicketType[],
    idx: number,
    direction: 'up' | 'down'
  ) => {
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= currentList.length || isRearrangingTickets) return;
    setIsRearrangingTickets(true);
    try {
      const reordered = [...currentList];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(targetIdx, 0, moved);

      // Assign clean 1..N sequential displayOrder so rearrangement is deterministic
      setTicketSortBy('display_order');
      for (let i = 0; i < reordered.length; i++) {
        const item = reordered[i];
        const desiredOrder = i + 1;
        if ((item.displayOrder ?? 0) !== desiredOrder) {
          await updateTicket({
            ...item,
            displayOrder: desiredOrder,
          });
        }
      }
      showToast(`Moved "${moved.name}" ${direction === 'up' ? 'up' : 'down'} to #${targetIdx + 1}.`);
    } catch (err: any) {
      showToast(`Failed to rearrange ticket: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsRearrangingTickets(false);
    }
  };

  const handleSaveCurrentSortAsDisplayOrder = async (currentList: TicketType[]) => {
    if (currentList.length === 0 || isRearrangingTickets) return;
    setIsRearrangingTickets(true);
    try {
      for (let i = 0; i < currentList.length; i++) {
        const item = currentList[i];
        const desiredOrder = i + 1;
        if ((item.displayOrder ?? 0) !== desiredOrder) {
          await updateTicket({
            ...item,
            displayOrder: desiredOrder,
          });
        }
      }
      setTicketSortBy('display_order');
      showToast(`Saved sequence #1–#${currentList.length} as official storefront ticket order.`);
    } catch (err: any) {
      showToast(`Failed to save sequence: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsRearrangingTickets(false);
    }
  };

  const handleCreateTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingField || !ticketForm.name.trim()) return;
    if (
      ticketForm.imageUrl.startsWith('blob:') ||
      ticketForm.coverImage.startsWith('blob:') ||
      ticketForm.packageImage.startsWith('blob:')
    ) {
      setUploadError('Please wait for the image upload to finish before saving.');
      return;
    }
    const targetEventId = ticketForm.eventId || events[0]?.id || '';
    const parentEvent = events.find((ev) => ev.id === targetEventId);
    const resolvedEventType: EventTypeKind =
      ticketForm.eventType || parentEvent?.eventType || 'motorsport';
    const targetCategory = ticketForm.category || categories[0]?.slug || 'grandstand';
    const allowedDays = getRaceDayOptionsForCategory(targetCategory);
    const targetRaceDay = ticketForm.raceDay || allowedDays[0] || 'General Access';
    const coverResolved = (ticketForm.coverImage || ticketForm.imageUrl || '').trim();

    const selectedPkg = ticketForm.packageId
      ? ticketPackages.find((p) => p.id === ticketForm.packageId)
      : undefined;

    const resolvedSection = ticketForm.section.trim();

    const generatedInitialBlocks =
      ticketForm.isAssignedSeating && initialSeatBlockPattern.trim()
        ? buildSeatBlocksFromPattern({
            ticketId: `tkt-${Date.now()}`,
            pattern: initialSeatBlockPattern.trim(),
            grandstand:
              ticketForm.motorsportDetails.grandstand ||
              ticketForm.sportsDetails.stand ||
              resolvedSection ||
              ticketForm.name.trim(),
            section:
              ticketForm.motorsportDetails.seatingSection ||
              ticketForm.concertDetails.seatingSection ||
              ticketForm.sportsDetails.section ||
              resolvedSection,
            row: ticketForm.sportsDetails.row || 'Row A',
            startSeatNumber: 1,
            gapBetweenBlocks: 2,
          })
        : undefined;

    const basePayload = {
      ...ticketForm,
      eventId: targetEventId,
      eventType: resolvedEventType,
      category: targetCategory,
      raceDay: targetRaceDay,
      section: resolvedSection,
      coverImage: coverResolved,
      imageUrl: coverResolved,
      packageImage: ticketForm.packageImage || selectedPkg?.imageUrl || '',
      packageName: ticketForm.packageName || selectedPkg?.name || '',
      packageDescription: ticketForm.packageDescription || selectedPkg?.description || '',
      capacity: Math.max(Number(ticketForm.capacity) || 0, Number(ticketForm.availableQuantity) || 0),
      availableQuantity: Math.max(0, Number(ticketForm.availableQuantity) || 0),
      ...(generatedInitialBlocks && generatedInitialBlocks.length > 0
        ? {
            seatBlocks: generatedInitialBlocks,
            seatAllocationRules: { allowSplitAcrossBlocks: false, preferExactBlockFit: false },
          }
        : {}),
    };

    const syncedPayload =
      generatedInitialBlocks && generatedInitialBlocks.length > 0
        ? syncTicketCountsFromSeatBlocks({ ...basePayload, id: 'temp' })
        : basePayload;

    const created = createTicket({
      ...syncedPayload,
      capacity: syncedPayload.capacity,
      availableQuantity: syncedPayload.availableQuantity,
    });
    setIsAddingTicket(false);
    setUploadError(null);
    setInitialSeatBlockPattern('');
    showToast(`Ticket "${created.name}" created and saved.`);
    setTicketForm(createEmptyTicketForm(targetEventId, resolvedEventType));
  };

  const handleDeleteTicket = (id: string, name: string) => {
    if (window.confirm(`Are you sure you want to delete ticket "${name}"?`)) {
      deleteTicket(id);
      showToast(`Ticket "${name}" deleted.`);
    }
  };

  // Hero Banner Handlers
  const handleCreateHeroBanner = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingField || !heroBannerForm.title.trim()) return;
    if (!heroBannerForm.desktopImage.trim()) {
      setUploadError('Please upload or provide a Desktop Hero Banner image.');
      return;
    }
    const created = createHeroBanner(heroBannerForm);
    setIsAddingHeroBanner(false);
    setUploadError(null);
    showToast(`Homepage Hero Banner "${created.title}" created.`);
    setHeroBannerForm(createEmptyHeroBannerForm());
  };

  const handleSaveHeroBanner = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingField || !editingHeroBanner) return;
    updateHeroBanner(editingHeroBanner);
    setEditingHeroBanner(null);
    setUploadError(null);
    showToast(`Homepage Hero Banner "${editingHeroBanner.title}" updated.`);
  };

  const handleDeleteHeroBanner = (id: string, title: string) => {
    if (window.confirm(`Delete homepage hero banner "${title}"?`)) {
      deleteHeroBanner(id);
      showToast(`Hero banner "${title}" deleted.`);
    }
  };

  // Ticket Package Handlers
  const handleCreatePackage = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingField || !packageForm.name.trim()) return;
    const created = createTicketPackage(packageForm);
    setIsAddingPackage(false);
    setUploadError(null);
    showToast(`Ticket Package "${created.name}" created.`);
    setPackageForm(createEmptyPackageForm(events[0]?.id || ''));
  };

  const handleSavePackage = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingField || !editingPackage) return;
    updateTicketPackage(editingPackage);
    setEditingPackage(null);
    setUploadError(null);
    showToast(`Ticket Package "${editingPackage.name}" updated.`);
  };

  const handleDeletePackage = (id: string, name: string) => {
    if (window.confirm(`Delete ticket package "${name}"?`)) {
      deleteTicketPackage(id);
      showToast(`Ticket package "${name}" deleted.`);
    }
  };

  // Handle Category Actions
  const openAddCategoryModal = () => {
    setCategoryForm({
      name: '',
      slug: '',
      description: '',
      badgeColor: '#0B1F3A',
      eventType: 'motorsport',
      visibleOnHomepage: true,
      displayOrder: categories.length + 1,
      raceDayOptions: [...raceDayOptions],
    });
    setNewCategoryRaceDayInput('');
    setIsAddingCategory(true);
  };

  const openEditCategoryModal = (cat: EventCategory) => {
    setEditingCategory({
      ...cat,
      eventType: cat.eventType || 'motorsport',
      visibleOnHomepage: cat.visibleOnHomepage ?? true,
      displayOrder: cat.displayOrder ?? 1,
      raceDayOptions:
        Array.isArray(cat.raceDayOptions) && cat.raceDayOptions.length > 0
          ? [...cat.raceDayOptions]
          : [...raceDayOptions],
    });
    setEditCategoryRaceDayInput('');
  };

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryForm.name.trim()) return;
    const slug = categoryForm.slug || categoryForm.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const cleanedDays = categoryForm.raceDayOptions
      .map((d) => d.trim())
      .filter(Boolean);
    addCategory({
      name: categoryForm.name,
      slug,
      description: categoryForm.description,
      badgeColor: categoryForm.badgeColor,
      eventType: categoryForm.eventType,
      visibleOnHomepage: categoryForm.visibleOnHomepage,
      displayOrder: categoryForm.displayOrder,
      raceDayOptions: cleanedDays.length > 0 ? cleanedDays : [...raceDayOptions],
    });
    setIsAddingCategory(false);
    showToast(`Category "${categoryForm.name}" created.`);
    setNewCategoryRaceDayInput('');
  };

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingCategory) {
      const cleanedDays = (editingCategory.raceDayOptions || [])
        .map((d) => d.trim())
        .filter(Boolean);
      updateCategory({
        ...editingCategory,
        raceDayOptions: cleanedDays.length > 0 ? cleanedDays : [...raceDayOptions],
      });
      setEditingCategory(null);
      setEditCategoryRaceDayInput('');
      showToast(`Category "${editingCategory.name}" updated.`);
    }
  };

  const handleDeleteCategory = (id: string, name: string) => {
    if (window.confirm(`Delete category "${name}"?`)) {
      deleteCategory(id);
      showToast(`Category "${name}" deleted.`);
    }
  };

  const handleAddGlobalRaceDayOption = () => {
    const trimmed = globalRaceDayInput.trim();
    if (!trimmed) return;
    if (raceDayOptions.includes(trimmed)) {
      showToast(`Session/day option "${trimmed}" already exists.`);
      return;
    }
    const next = [...raceDayOptions, trimmed];
    updateRaceDayOptions(next);
    setGlobalRaceDayInput('');
    showToast(`Added session/day option "${trimmed}".`);
  };

  const handleSaveGlobalRaceDayEdit = (idx: number) => {
    const trimmed = editingGlobalRaceDayValue.trim();
    if (!trimmed) return;
    const oldVal = raceDayOptions[idx];
    const next = raceDayOptions.map((opt, i) => (i === idx ? trimmed : opt));
    updateRaceDayOptions(next);
    categories.forEach((cat) => {
      if (Array.isArray(cat.raceDayOptions) && cat.raceDayOptions.includes(oldVal)) {
        updateCategory({
          ...cat,
          raceDayOptions: cat.raceDayOptions.map((o) => (o === oldVal ? trimmed : o)),
        });
      }
    });
    setEditingGlobalRaceDayIdx(null);
    setEditingGlobalRaceDayValue('');
    showToast(`Updated option "${oldVal}" → "${trimmed}".`);
  };

  const handleRemoveGlobalRaceDayOption = (optToRemove: string) => {
    if (raceDayOptions.length <= 1) {
      showToast('At least one session/day option must remain.');
      return;
    }
    const next = raceDayOptions.filter((o) => o !== optToRemove);
    updateRaceDayOptions(next);
    showToast(`Removed session/day option "${optToRemove}".`);
  };

  // Handle Email Sending
  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailForm.recipientEmail.trim() || !emailForm.subject.trim()) return;
    const res = await sendCustomEmail({
      recipientEmail: emailForm.recipientEmail,
      recipientName: emailForm.recipientName || 'Valued Guest',
      subject: emailForm.subject,
      bodyText: emailForm.bodyText,
      template: emailForm.template
    });
    setIsComposingEmail(false);
    showToast(res.message);
    setEmailForm({
      recipientEmail: '',
      recipientName: '',
      template: 'custom_announcement',
      subject: '',
      bodyText: ''
    });
  };

  // Handle Discount Create
  const handleCreateDiscount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!discountForm.code.trim()) return;
    createDiscountCode({
      code: discountForm.code.toUpperCase().trim(),
      discountPercent: discountForm.discountPercent || undefined,
      discountAmount: discountForm.discountAmount || undefined,
      minSpend: discountForm.minSpend,
      maxUsage: discountForm.maxUsage,
      validUntil: discountForm.validUntil,
      active: discountForm.active
    });
    setIsAddingDiscount(false);
    showToast(`Discount code ${discountForm.code.toUpperCase()} created.`);
    setDiscountForm({
      code: '',
      discountPercent: 10,
      discountAmount: 0,
      minSpend: 200,
      maxUsage: 100,
      validUntil: '2026-12-31',
      active: true
    });
  };

  // Handle Refund
  const handleTriggerRefund = (orderId: string) => {
    const reason = prompt('Please enter refund reason for audit records:', 'Customer requested cancellation per promoter policy');
    if (reason) {
      const res = refundOrder(orderId, reason);
      showToast(res.message);
    }
  };

  // Handle Email Resend
  const handleResendEmail = async (orderId: string) => {
    const res = await resendConfirmationEmail(orderId);
    showToast(res.message);
  };

  // Filtered & Sorted Tickets
  const filteredTickets = React.useMemo(() => {
    const base = tickets.filter((t) => {
      if (ticketEventFilter !== 'all' && t.eventId !== ticketEventFilter) return false;
      if (ticketCategoryFilter !== 'all' && t.category !== ticketCategoryFilter) return false;
      if (ticketStatusFilter !== 'all') {
        const flags = getTicketFlags(t);
        const effectiveStatus =
          t.status === 'sold_out' || flags.outOfStock
            ? 'sold_out'
            : t.status === 'low_inventory' || flags.limitedTicketsOnly
              ? 'low_inventory'
              : 'available';
        if (effectiveStatus !== ticketStatusFilter) return false;
      }
      if (ticketSearch.trim()) {
        const q = ticketSearch.toLowerCase();
        return (
          t.name.toLowerCase().includes(q) ||
          t.section.toLowerCase().includes(q) ||
          t.raceDay.toLowerCase().includes(q) ||
          (t.ticketType || '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...base].sort((a, b) => {
      if (ticketSortBy === 'price_asc') return a.price - b.price;
      if (ticketSortBy === 'price_desc') return b.price - a.price;
      if (ticketSortBy === 'stock_desc') {
        return computeTicketSeatSummary(b).availableSeats - computeTicketSeatSummary(a).availableSeats;
      }
      if (ticketSortBy === 'stock_asc') {
        return computeTicketSeatSummary(a).availableSeats - computeTicketSeatSummary(b).availableSeats;
      }
      if (ticketSortBy === 'name_asc') return a.name.localeCompare(b.name);
      const orderDiff = (a.displayOrder ?? 999) - (b.displayOrder ?? 999);
      if (orderDiff !== 0) return orderDiff;
      return a.price - b.price;
    });
  }, [tickets, ticketEventFilter, ticketCategoryFilter, ticketStatusFilter, ticketSearch, ticketSortBy]);

  // Filtered Events
  const filteredEvents = events.filter((e) => {
    if (eventTypeFilter !== 'all' && (e.eventType || 'motorsport') !== eventTypeFilter) {
      return false;
    }
    if (!eventSearch.trim()) return true;
    const q = eventSearch.toLowerCase();
    return (
      e.name.toLowerCase().includes(q) ||
      (e.venueName || e.circuit || '').toLowerCase().includes(q) ||
      (e.city || e.location || '').toLowerCase().includes(q) ||
      e.country.toLowerCase().includes(q)
    );
  });

  // Aggregated Customers Directory from Orders
  const customerRecords = React.useMemo(() => {
    const map = new Map<
      string,
      {
        email: string;
        name: string;
        phone: string;
        country: string;
        ordersCount: number;
        ticketsCount: number;
        totalSpent: number;
        lastOrderAt: string;
      }
    >();
    orders.forEach((o) => {
      const key = (o.customerEmail || '').toLowerCase().trim();
      if (!key) return;
      const existing = map.get(key);
      const validSpend = o.status !== 'refunded' ? o.total : 0;
      if (!existing) {
        map.set(key, {
          email: o.customerEmail,
          name: o.customerName,
          phone: o.customerPhone || '—',
          country: o.customerCountry || '—',
          ordersCount: 1,
          ticketsCount: o.tickets.length,
          totalSpent: validSpend,
          lastOrderAt: o.createdAt,
        });
      } else {
        existing.ordersCount += 1;
        existing.ticketsCount += o.tickets.length;
        existing.totalSpent += validSpend;
        if (o.createdAt > existing.lastOrderAt) {
          existing.lastOrderAt = o.createdAt;
        }
      }
    });
    return Array.from(map.values()).filter((c) => {
      if (!customerSearch.trim()) return true;
      const q = customerSearch.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q)
      );
    });
  }, [orders, customerSearch]);

  // Filtered Orders
  const filteredOrders = orders.filter((o) => {
    if (orderStatusFilter !== 'all') {
      if (orderStatusFilter === 'confirmed' && o.status !== 'confirmed' && o.status !== 'paid') return false;
      if (orderStatusFilter === 'refunded' && o.status !== 'refunded') return false;
      if (orderStatusFilter === 'pending_payment' && o.status !== 'pending_payment') return false;
      if (orderStatusFilter === 'payment_failed' && o.status !== 'payment_failed') return false;
      if (orderStatusFilter === 'cancelled' && o.status !== 'cancelled') return false;
      if (orderStatusFilter === 'issuance_pending' && o.tickets.length > 0) return false;
      if (orderStatusFilter === 'email_failed') {
        const hasFailedEmail = emailJobs.some((j) => j.orderId === o.id && j.status === 'failed');
        if (!hasFailedEmail) return false;
      }
      if (orderStatusFilter === 'expired' && o.status !== 'expired') return false;
    }
    if (!orderSearch.trim()) return true;
    const q = orderSearch.toLowerCase();
    return (
      o.orderNumber.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.customerEmail.toLowerCase().includes(q) ||
      (o.paymentId || '').toLowerCase().includes(q) ||
      (o.stripeSessionId || '').toLowerCase().includes(q)
    );
  });

  // ==========================================
  // LOGIN SCREEN (If not authenticated)
  // ==========================================
  if (!isAdminAuthenticated) {
    return (
      <div className="bg-[#F5F7FA] min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-2xl shadow-xl overflow-hidden">
          
          {/* Header */}
          <div className="bg-[#0B1F3A] p-6 text-white text-center border-b border-[#163A63]">
            <div className="bg-white px-3.5 py-1.5 rounded-lg inline-flex items-center mx-auto mb-3 shadow-md">
              <img
                src="/assets/aistudio/mastro-logo_504ab54e.png"
                alt="Mastro Tickets"
                className="h-8 w-auto object-contain"
              />
            </div>
            <p className="text-xs text-slate-300 uppercase tracking-wider font-semibold">
              Admin & Operations Portal
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleAdminLogin} className="p-6 sm:p-8 space-y-4 text-xs">
            {requiresServerClaim && (
              <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg text-xs space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span>First-Run Admin Credential Setup</span>
                </div>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  Enter your administrator email and password below to securely hash and lock your admin credentials on the server, or set <code className="font-mono font-bold">ADMIN_EMAIL</code> and <code className="font-mono font-bold">ADMIN_PASSWORD</code> in Settings → Secrets.
                </p>
              </div>
            )}

            {loginError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs flex items-center gap-2">
                <X className="w-4 h-4 shrink-0 text-red-600" />
                <span>{loginError}</span>
              </div>
            )}

            <div>
              <label className="block text-[#64748B] font-bold uppercase tracking-wider mb-1.5">
                Administrator Email
              </label>
              <input
                type="email"
                required
                autoComplete="username"
                placeholder="adminWebapp@mastrotickets.co"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-[#111827] font-medium focus:border-[#123B67] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[#64748B] font-bold uppercase tracking-wider mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                placeholder="Enter administrator password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-[#111827] font-medium focus:border-[#123B67] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isEmailAuthBusy || isGoogleAuthBusy}
              className="w-full py-3 bg-[#123B67] hover:bg-[#1D5288] text-white font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer shadow-md text-xs mt-2 flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {isEmailAuthBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {isEmailAuthBusy
                  ? 'Verifying Credentials...'
                  : requiresServerClaim
                  ? 'Activate & Sign In as Administrator'
                  : 'Sign In to Admin Operations'}
              </span>
            </button>



            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="text-xs text-[#64748B] hover:text-[#0B1F3A] underline cursor-pointer"
              >
                Return to Customer Storefront
              </button>
            </div>
          </form>

        </div>
      </div>
    );
  }

  // ==========================================
  // AUTHENTICATED ADMIN PANEL
  // ==========================================
  return (
    <div className="bg-[#F5F7FA] min-h-screen text-[#111827] flex flex-col font-sans">
      
      {/* Top Bar */}
      <div className="bg-white border-b border-[#E2E8F0] px-4 sm:px-8 py-3 flex items-center justify-between shadow-2xs">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/')}
            className="cursor-pointer focus:outline-none flex items-center hover:opacity-90 transition-opacity"
            title="Go to Storefront"
          >
            <img
              src="/assets/aistudio/mastro-logo_504ab54e.png"
              alt="Mastro Tickets"
              className="h-8 sm:h-9 w-auto object-contain"
            />
          </button>
          <span className="text-slate-300">/</span>
          <span className="text-xs font-mono text-[#15803D] font-bold">ADMIN OPERATIONS</span>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3.5 text-xs flex-wrap justify-end">



          <div className="flex items-center gap-2">
            <span className="text-[#64748B] hidden md:inline font-mono">
              {firebaseAuthEmail || activeAdminEmail || 'adminWebapp@mastrotickets.co'}
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#123B67] text-white uppercase">
              {isFirebaseAdmin ? 'Firestore + Cache' : 'LocalStorage Cache + Sync'}
            </span>
          </div>

          <button
            onClick={() => navigate('/')}
            className="text-xs font-semibold text-[#123B67] hover:text-[#1D5288] flex items-center gap-1 cursor-pointer"
          >
            <span>Storefront</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={handleAdminLogout}
            title="Log out from admin"
            className="p-1.5 text-[#64748B] hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {toastMessage && (
        <div className="fixed top-16 right-6 z-50 p-4 bg-white border border-[#15803D] rounded-lg text-xs text-[#15803D] shadow-xl flex items-center gap-2 animate-in slide-in-from-top-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Admin Workspace: Sidebar + Content */}
      <div className="flex-1 flex flex-col md:flex-row">
        
        {/* Sidebar */}
        <aside className="w-full md:w-64 bg-white border-r border-[#E2E8F0] p-4 space-y-1 shrink-0">
          {[
            { id: 'dashboard', label: '1. Dashboard', icon: LayoutDashboard },
            { id: 'events', label: '2. Events', icon: Calendar, badge: events.length },
            { id: 'categories', label: '3. Event Categories', icon: Layers, badge: categories.length },
            { id: 'tickets', label: '4. Tickets', icon: Ticket, badge: tickets.length },
            { id: 'packages', label: '5. Ticket Packages', icon: Package, badge: ticketPackages.length },
            { id: 'hero_banners', label: '6. Homepage Hero Banners', icon: Sparkles, badge: heroBanners.length },
            { id: 'media', label: '7. Media Management', icon: ImageIcon },
            { id: 'customers', label: '8. Customers', icon: Users, badge: customerRecords.length },
            { id: 'orders', label: '9. Orders', icon: ShoppingBag, badge: orders.length },
            { id: 'ledger', label: '10. Transactions & Ledger', icon: Database, badge: inventoryLedger.length },
            { id: 'discounts', label: '11. Marketing & Promos', icon: Tag, badge: discounts.length },
            { id: 'emails', label: '12. Email Dispatch Logs', icon: Mail, badge: emailJobs.length },
            { id: 'audit', label: '13. Audit Security Log', icon: History, badge: auditLogs.length },
            { id: 'system', label: '14. Settings & Health', icon: ShieldCheck }
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as AdminTabKey)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer text-left ${
                  isActive
                    ? 'bg-[#123B67] text-white shadow-xs'
                    : 'text-[#64748B] hover:bg-[#F5F7FA] hover:text-[#0B1F3A]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </div>
                {tab.badge !== undefined && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                    isActive ? 'bg-white/20 text-white' : 'bg-[#F5F7FA] text-[#64748B] border border-[#E2E8F0]'
                  }`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Content Pane */}
        <main className="flex-1 p-6 sm:p-8 overflow-y-auto bg-[#F5F7FA]">
          
          {/* ==========================================
              1. DASHBOARD
             ========================================== */}
          {activeTab === 'dashboard' && (
            <div className="space-y-8 max-w-6xl">
              <div>
                <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                  Executive Dashboard
                </h2>
                <p className="text-xs text-[#64748B] mt-1">
                  Live commerce metrics across all events, ticket categories, hero banners, and verified Stripe transactions.
                </p>
              </div>

              {/* Metric Cards Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-[#E2E8F0] p-5 rounded-xl shadow-2xs">
                  <div className="flex justify-between items-center text-xs text-[#64748B]">
                    <span>Gross Sales</span>
                    <DollarSign className="w-4 h-4 text-[#15803D]" />
                  </div>
                  <div className="text-2xl font-black text-[#0B1F3A] font-mono mt-2 tabular-nums">
                    {formatPrice(totalGrossSales)}
                  </div>
                  <div className="text-[11px] text-[#15803D] mt-1 flex items-center gap-1 font-semibold">
                    <TrendingUp className="w-3 h-3" />
                    <span>Verified Stripe Revenue</span>
                  </div>
                </div>

                <div className="bg-white border border-[#E2E8F0] p-5 rounded-xl shadow-2xs">
                  <div className="flex justify-between items-center text-xs text-[#64748B]">
                    <span>Total Bookings</span>
                    <ShoppingBag className="w-4 h-4 text-[#123B67]" />
                  </div>
                  <div className="text-2xl font-black text-[#0B1F3A] font-mono mt-2 tabular-nums">
                    {totalOrdersCount}
                  </div>
                  <div className="text-[11px] text-[#64748B] mt-1">
                    Confirmed orders on file
                  </div>
                </div>

                <div className="bg-white border border-[#E2E8F0] p-5 rounded-xl shadow-2xs">
                  <div className="flex justify-between items-center text-xs text-[#64748B]">
                    <span>Tickets Issued</span>
                    <Ticket className="w-4 h-4 text-[#163A63]" />
                  </div>
                  <div className="text-2xl font-black text-[#0B1F3A] font-mono mt-2 tabular-nums">
                    {ticketsSoldCount}
                  </div>
                  <div className="text-[11px] text-[#64748B] mt-1">
                    Barcoded passes delivered
                  </div>
                </div>

                <div className="bg-white border border-[#E2E8F0] p-5 rounded-xl shadow-2xs">
                  <div className="flex justify-between items-center text-xs text-[#64748B]">
                    <span>Remaining Inventory</span>
                    <Users className="w-4 h-4 text-[#B45309]" />
                  </div>
                  <div className="text-2xl font-black text-[#0B1F3A] font-mono mt-2 tabular-nums">
                    {totalInventoryRemaining}
                  </div>
                  <div className="text-[11px] text-[#64748B] mt-1">
                    Available seats & passes
                  </div>
                </div>
              </div>

              {/* Quick Actions Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <button
                  onClick={() => {
                    setActiveTab('events');
                    setIsAddingEvent(true);
                  }}
                  className="p-3.5 bg-white border border-[#E2E8F0] hover:border-[#123B67] rounded-xl text-left transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-[#123B67]" />
                    <span>Create New Event</span>
                  </div>
                  <p className="text-[11px] text-[#64748B] mt-1">F1, Concert, Festival, Sports, Custom</p>
                </button>
                <button
                  onClick={() => {
                    setActiveTab('tickets');
                    setIsAddingTicket(true);
                  }}
                  className="p-3.5 bg-white border border-[#E2E8F0] hover:border-[#123B67] rounded-xl text-left transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-[#123B67]" />
                    <span>Create New Ticket</span>
                  </div>
                  <p className="text-[11px] text-[#64748B] mt-1">3-section category-aware form</p>
                </button>
                <button
                  onClick={() => {
                    setActiveTab('hero_banners');
                    setIsAddingHeroBanner(true);
                  }}
                  className="p-3.5 bg-white border border-[#E2E8F0] hover:border-[#123B67] rounded-xl text-left transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#123B67]" />
                    <span>Add Hero Banner</span>
                  </div>
                  <p className="text-[11px] text-[#64748B] mt-1">Independent homepage hero slide</p>
                </button>
                <button
                  onClick={() => {
                    setActiveTab('packages');
                    setIsAddingPackage(true);
                  }}
                  className="p-3.5 bg-white border border-[#E2E8F0] hover:border-[#123B67] rounded-xl text-left transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-[#123B67]" />
                    <span>Create Ticket Package</span>
                  </div>
                  <p className="text-[11px] text-[#64748B] mt-1">VIP, Hospitality, Platinum, Custom</p>
                </button>
              </div>

              {/* Recent Orders Overview */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-sports font-bold text-base text-[#0B1F3A] uppercase tracking-wide">
                    Recent Customer Orders
                  </h3>
                  <button
                    onClick={() => setActiveTab('orders')}
                    className="text-xs text-[#123B67] hover:underline font-semibold cursor-pointer"
                  >
                    View All Orders →
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-[#64748B] font-bold">
                        <th className="pb-2.5">Order #</th>
                        <th className="pb-2.5">Customer</th>
                        <th className="pb-2.5">Date</th>
                        <th className="pb-2.5">Total</th>
                        <th className="pb-2.5">Status</th>
                        <th className="pb-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {orders.slice(0, 5).map((o) => (
                        <tr key={o.id} className="hover:bg-[#F5F7FA]">
                          <td className="py-3 font-mono font-bold text-[#0B1F3A]">{o.orderNumber}</td>
                          <td className="py-3 text-[#111827]">{o.customerName}</td>
                          <td className="py-3 text-[#64748B]">{new Date(o.createdAt).toLocaleDateString()}</td>
                          <td className="py-3 font-mono font-bold text-[#111827]">{formatPrice(o.total)}</td>
                          <td className="py-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              o.status === 'confirmed' || o.status === 'paid' ? 'bg-[#15803D]/10 text-[#15803D]' : 'bg-red-50 text-red-600'
                            }`}>
                              {o.status}
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            <button
                              onClick={() => setSelectedOrderDetails(o)}
                              className="px-2.5 py-1 bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#0B1F3A] rounded text-[11px] font-semibold cursor-pointer"
                            >
                              Details
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ==========================================
              2. EVENTS MANAGEMENT
             ========================================== */}
          {activeTab === 'events' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                    Dynamic Events ({filteredEvents.length})
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Create and manage independent events across Formula 1 & Motorsports, Concerts, Festivals, Sports, Conferences, and Custom categories.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    value={eventTypeFilter}
                    onChange={(e) => setEventTypeFilter(e.target.value)}
                    className="px-3 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#111827] focus:border-[#123B67] focus:outline-none cursor-pointer"
                  >
                    <option value="all">All Event Types</option>
                    {(Object.keys(EVENT_TYPE_LABELS) as EventTypeKind[]).map((kind) => (
                      <option key={kind} value={kind}>
                        {EVENT_TYPE_LABELS[kind]}
                      </option>
                    ))}
                  </select>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search events, venues, cities..."
                      value={eventSearch}
                      onChange={(e) => setEventSearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#111827] focus:border-[#123B67] focus:outline-none"
                    />
                  </div>

                  <button
                    onClick={() => {
                      setEventForm(createEmptyEventForm());
                      setIsAddingEvent(true);
                    }}
                    className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create Event</span>
                  </button>
                </div>
              </div>

              {/* Events Table */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#F5F7FA] border-b border-[#E2E8F0] text-[#64748B] font-bold">
                      <th className="p-3.5">Event & Media</th>
                      <th className="p-3.5">Category / Type</th>
                      <th className="p-3.5">Venue & Location</th>
                      <th className="p-3.5">Schedule</th>
                      <th className="p-3.5">Starting Price</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredEvents.map((evt) => {
                      const thumb = evt.thumbnailImage || evt.listingImage || evt.detailBannerImage || evt.banner;
                      const typeLabel = EVENT_TYPE_LABELS[evt.eventType || 'motorsport'] || 'Event';
                      return (
                        <tr key={evt.id} className="hover:bg-[#F5F7FA]">
                          <td className="p-3.5">
                            <div className="flex items-center gap-3">
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={evt.name}
                                  className="w-14 h-10 object-cover rounded border border-[#E2E8F0] shrink-0"
                                />
                              ) : (
                                <div className="w-14 h-10 rounded bg-[#0B1F3A] text-white flex items-center justify-center text-[10px] font-bold shrink-0">
                                  NO IMG
                                </div>
                              )}
                              <div>
                                <div className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
                                  {evt.flag && <span>{evt.flag}</span>}
                                  <span>{evt.name}</span>
                                </div>
                                <div className="text-[10px] text-[#64748B] font-mono">/events/{evt.slug}</div>
                                {evt.featured && (
                                  <span className="inline-block mt-0.5 px-1.5 py-0.2 bg-[#123B67]/10 text-[#123B67] rounded text-[10px] font-bold">
                                    Featured Event
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="p-3.5">
                            <span className="px-2 py-0.5 bg-[#0B1F3A]/10 text-[#0B1F3A] rounded text-[10px] font-bold uppercase">
                              {evt.categoryName || typeLabel}
                            </span>
                            {evt.organizer && (
                              <div className="text-[10px] text-[#64748B] mt-0.5">Org: {evt.organizer}</div>
                            )}
                          </td>
                          <td className="p-3.5 text-[#64748B]">
                            <div className="font-semibold text-[#0B1F3A]">{evt.venueName || evt.circuit || '—'}</div>
                            <div className="text-[11px]">{evt.city || evt.location}{evt.country ? `, ${evt.country}` : ''}</div>
                          </td>
                          <td className="p-3.5 text-[#111827]">
                            <div>{evt.dates}</div>
                            {(evt.startTime || evt.endTime) && (
                              <div className="text-[10px] text-[#64748B] font-mono">
                                {evt.startTime}{evt.endTime ? ` - ${evt.endTime}` : ''} ({evt.timezone})
                              </div>
                            )}
                          </td>
                          <td className="p-3.5 font-mono font-bold text-[#111827]">{formatPrice(evt.startingPrice)}</td>
                          <td className="p-3.5">
                            <button
                              type="button"
                              onClick={() => {
                                const nextStatus = evt.status === 'published' ? 'draft' : 'published';
                                updateEvent({ ...evt, status: nextStatus });
                                showToast(`Event "${evt.name}" is now ${nextStatus}.`);
                              }}
                              title="Click to toggle Published / Draft"
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase cursor-pointer ${
                                evt.status === 'published'
                                  ? 'bg-[#15803D]/10 text-[#15803D]'
                                  : evt.status === 'draft'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {evt.status}
                            </button>
                          </td>
                          <td className="p-3.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => {
                                  setTicketEventFilter(evt.id);
                                  const firstEvtTicket = tickets.find((t) => t.eventId === evt.id);
                                  if (firstEvtTicket) {
                                    setSeatInventoryTicketId(firstEvtTicket.id);
                                  }
                                  setActiveTab('tickets');
                                  setTicketSubTab('seat_inventory');
                                }}
                                title="Configure Seat Blocks & Seat Inventory for this Event"
                                className="px-2 py-1 bg-[#123B67]/10 hover:bg-[#123B67]/20 text-[#123B67] rounded text-[10px] font-bold uppercase cursor-pointer"
                              >
                                Seats
                              </button>
                              <button
                                onClick={() => navigate(`/events/${evt.slug}`)}
                                title="View Public Event Page"
                                className="p-1.5 bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#0B1F3A] rounded cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setSelectedEventDetails(evt)}
                                title="Inspect Event"
                                className="p-1.5 bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#0B1F3A] rounded cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setEditingEvent(evt)}
                                title="Edit Event"
                                className="p-1.5 bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#123B67] rounded cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteEvent(evt.id, evt.name)}
                                title="Delete Event"
                                className="p-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ==========================================
              3. TICKETS & INVENTORY
             ========================================== */}
          {activeTab === 'tickets' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                    Tickets & Inventory ({filteredTickets.length})
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Manage event tickets, independent ticket cover & package visuals, features, benefits, dynamic category-specific fields, and seat stock.
                  </p>
                </div>

                <button
                  onClick={() => {
                    const defaultEvt = events[0];
                    setTicketForm(createEmptyTicketForm(defaultEvt?.id || '', defaultEvt?.eventType || 'motorsport'));
                    setIsAddingTicket(true);
                  }}
                  className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0 self-start sm:self-auto"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Ticket</span>
                </button>
              </div>

              {/* Subtab Switcher */}
              <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E8F0] pb-2">
                <button
                  onClick={() => setTicketSubTab('catalog')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    ticketSubTab === 'catalog'
                      ? 'bg-[#123B67] text-white shadow-2xs'
                      : 'bg-white border border-[#E2E8F0] text-[#64748B] hover:bg-[#F5F7FA]'
                  }`}
                >
                  Product Catalog & Stock ({filteredTickets.length})
                </button>
                <button
                  onClick={() => {
                    if (!seatInventoryTicketId && filteredTickets[0]) {
                      setSeatInventoryTicketId(filteredTickets[0].id);
                    }
                    setTicketSubTab('seat_inventory');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-1.5 ${
                    ticketSubTab === 'seat_inventory'
                      ? 'bg-[#0B1F3A] text-white shadow-2xs'
                      : 'bg-white border border-[#E2E8F0] text-[#0B1F3A] hover:bg-[#F5F7FA]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Seat Inventory Management</span>
                </button>
                <button
                  onClick={() => setTicketSubTab('issued_passes')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    ticketSubTab === 'issued_passes'
                      ? 'bg-[#123B67] text-white shadow-2xs'
                      : 'bg-white border border-[#E2E8F0] text-[#64748B] hover:bg-[#F5F7FA]'
                  }`}
                >
                  Issued Passes Registry ({orders.reduce((acc, o) => acc + o.tickets.length, 0)})
                </button>
              </div>

              {ticketSubTab === 'seat_inventory' ? (
                <AdminSeatInventoryManager
                  events={events}
                  tickets={tickets}
                  orders={orders}
                  selectedEventId={ticketEventFilter}
                  selectedTicketId={seatInventoryTicketId || filteredTickets[0]?.id || tickets[0]?.id || ''}
                  onSelectEventId={setTicketEventFilter}
                  onSelectTicketId={setSeatInventoryTicketId}
                  onUpdateTicket={updateTicket}
                  onInspectOrder={(ord) => {
                    setSelectedOrderDetails(ord);
                  }}
                  onNotify={showToast}
                />
              ) : ticketSubTab === 'catalog' ? (
                <>
                  {/* Filters, Sorting & Rearrange Toolbar */}
                  <div className="bg-white border border-[#E2E8F0] rounded-xl p-3 sm:p-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="flex-1 min-w-[200px] relative">
                        <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          placeholder="Search ticket name, section, type, day..."
                          value={ticketSearch}
                          onChange={(e) => setTicketSearch(e.target.value)}
                          className="w-full pl-8 pr-3 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs text-[#111827] focus:border-[#123B67] focus:outline-none"
                        />
                      </div>

                      <div className="w-44">
                        <select
                          value={ticketEventFilter}
                          onChange={(e) => setTicketEventFilter(e.target.value)}
                          className="w-full px-3 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs text-[#111827] focus:border-[#123B67] focus:outline-none cursor-pointer"
                        >
                          <option value="all">All Events</option>
                          {events.map((evt) => (
                            <option key={evt.id} value={evt.id}>
                              {evt.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="w-40">
                        <select
                          value={ticketCategoryFilter}
                          onChange={(e) => setTicketCategoryFilter(e.target.value)}
                          className="w-full px-3 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs text-[#111827] focus:border-[#123B67] focus:outline-none cursor-pointer"
                        >
                          <option value="all">All Categories</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.slug}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="w-44">
                        <select
                          value={ticketStatusFilter}
                          onChange={(e) => setTicketStatusFilter(e.target.value as any)}
                          className="w-full px-3 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs text-[#111827] focus:border-[#123B67] focus:outline-none cursor-pointer"
                        >
                          <option value="all">All Statuses & Flags</option>
                          <option value="available">Available (In Stock)</option>
                          <option value="low_inventory">Limited Tickets Only</option>
                          <option value="sold_out">Out of Stock / Sold Out</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold text-[#0B1F3A] uppercase tracking-wider">
                          Rearrange / Sort By:
                        </span>
                        <select
                          value={ticketSortBy}
                          onChange={(e) => setTicketSortBy(e.target.value as any)}
                          className="px-3 py-1.5 bg-[#F5F7FA] border border-[#CBD5E1] rounded-lg text-xs font-bold text-[#0B1F3A] focus:border-[#123B67] focus:outline-none cursor-pointer"
                        >
                          <option value="display_order">Storefront Display Order (#1 → #N)</option>
                          <option value="price_asc">Price: Low → High</option>
                          <option value="price_desc">Price: High → Low</option>
                          <option value="stock_desc">Available Tickets: High → Low</option>
                          <option value="stock_asc">Available Tickets: Low → High</option>
                          <option value="name_asc">Ticket Name: A → Z</option>
                        </select>

                        <button
                          type="button"
                          disabled={isRearrangingTickets || filteredTickets.length === 0}
                          onClick={() => handleSaveCurrentSortAsDisplayOrder(filteredTickets)}
                          className="px-3 py-1.5 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          title="Assigns #1, #2, #3... in the current visible order and saves to storefront"
                        >
                          {isRearrangingTickets
                            ? 'Updating Order...'
                            : 'Save Current Sequence as Storefront Order (1..N)'}
                        </button>
                      </div>

                      <div className="text-[11px] text-[#64748B]">
                        Use <strong>↑ / ↓</strong> or type a <strong># Order</strong> number to rearrange tickets, or click flag pills to toggle <strong>Limited Tickets Only</strong> / <strong>Out of Stock</strong>.
                      </div>
                    </div>
                  </div>

                  {/* Tickets Table */}
                  <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto shadow-2xs">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-[#F5F7FA] border-b border-[#E2E8F0] text-[#64748B] font-bold">
                          <th className="p-3.5 w-24">Order (#)</th>
                          <th className="p-3.5">Ticket & Independent Media</th>
                          <th className="p-3.5">Event & Type</th>
                          <th className="p-3.5">Category & Section</th>
                          <th className="p-3.5">Day / Session</th>
                          <th className="p-3.5">Price & VAT</th>
                          <th className="p-3.5">Inventory</th>
                          <th className="p-3.5">Status & Storefront Flags</th>
                          <th className="p-3.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {filteredTickets.map((t, idx) => {
                          const parentEvt = events.find((e) => e.id === t.eventId);
                          const cover = t.coverImage || t.imageUrl || t.packageImage;
                          const flags = getTicketFlags(t);
                          const isOutOfStock = t.status === 'sold_out' || flags.outOfStock;
                          const isLimitedOnly = !isOutOfStock && (t.status === 'low_inventory' || flags.limitedTicketsOnly);
                          return (
                            <tr key={t.id} className="hover:bg-[#F5F7FA]">
                              {/* Rearrange / Display Order Column */}
                              <td className="p-3.5">
                                <div className="flex items-center gap-1">
                                  <div className="flex flex-col gap-0.5">
                                    <button
                                      type="button"
                                      disabled={idx === 0 || isRearrangingTickets}
                                      onClick={() => handleMoveTicketOrder(filteredTickets, idx, 'up')}
                                      title="Move Ticket Up"
                                      className="p-1 bg-[#F5F7FA] hover:bg-[#E2E8F0] border border-[#CBD5E1] rounded text-[#0B1F3A] disabled:opacity-30 cursor-pointer"
                                    >
                                      <ArrowUp className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === filteredTickets.length - 1 || isRearrangingTickets}
                                      onClick={() => handleMoveTicketOrder(filteredTickets, idx, 'down')}
                                      title="Move Ticket Down"
                                      className="p-1 bg-[#F5F7FA] hover:bg-[#E2E8F0] border border-[#CBD5E1] rounded text-[#0B1F3A] disabled:opacity-30 cursor-pointer"
                                    >
                                      <ArrowDown className="w-3 h-3" />
                                    </button>
                                  </div>
                                  {inlineEditTicketId === t.id ? (
                                    <input
                                      type="number"
                                      min={1}
                                      value={inlineEditDisplayOrder}
                                      onChange={(e) =>
                                        setInlineEditDisplayOrder(Math.max(1, Number(e.target.value) || 1))
                                      }
                                      className="w-12 px-1.5 py-1 bg-white border border-[#123B67] rounded text-xs font-mono font-bold text-center text-[#0B1F3A]"
                                      title="Display Order"
                                    />
                                  ) : (
                                    <input
                                      type="number"
                                      min={1}
                                      defaultValue={t.displayOrder ?? idx + 1}
                                      key={`${t.id}-${t.displayOrder ?? idx + 1}`}
                                      onBlur={(e) => {
                                        const val = Math.max(1, Number(e.target.value) || 1);
                                        if (val !== (t.displayOrder ?? idx + 1)) {
                                          void handleSetTicketDisplayOrder(t, val);
                                        }
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          (e.target as HTMLInputElement).blur();
                                        }
                                      }}
                                      title="Type order number and press Enter to rearrange"
                                      className="w-12 px-1.5 py-1 bg-[#F5F7FA] hover:bg-white focus:bg-white border border-[#CBD5E1] focus:border-[#123B67] rounded text-xs font-mono font-bold text-center text-[#0B1F3A]"
                                    />
                                  )}
                                </div>
                              </td>

                              <td className="p-3.5">
                                <div className="flex items-center gap-3">
                                  {cover ? (
                                    <img
                                      src={cover}
                                      alt={t.name}
                                      className="w-12 h-9 object-cover rounded border border-[#E2E8F0] shrink-0"
                                    />
                                  ) : (
                                    <div className="w-12 h-9 rounded bg-slate-100 border border-[#E2E8F0] text-[#64748B] flex items-center justify-center text-[9px] font-bold shrink-0">
                                      NO IMG
                                    </div>
                                  )}
                                  <div className="min-w-[150px]">
                                    {inlineEditTicketId === t.id ? (
                                      <input
                                        type="text"
                                        value={inlineEditName}
                                        onChange={(e) => setInlineEditName(e.target.value)}
                                        placeholder="Ticket Name"
                                        className="w-full px-2 py-1 bg-white border border-[#123B67] rounded text-xs font-bold text-[#0B1F3A] mb-1"
                                      />
                                    ) : (
                                      <div className="font-bold text-[#0B1F3A]">{t.name}</div>
                                    )}
                                    <div className="text-[10px] text-[#64748B]">
                                      {t.features?.length || 0} features · {t.benefits?.length || 0} benefits
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="p-3.5">
                                <div className="font-semibold text-[#0B1F3A] truncate max-w-[160px]">
                                  {parentEvt?.name || t.eventId}
                                </div>
                                <span className="text-[10px] text-[#64748B] uppercase font-mono">
                                  {t.ticketType || 'Standard'}
                                </span>
                              </td>
                              <td className="p-3.5">
                                <span className="font-mono text-[10px] uppercase bg-[#123B67]/10 text-[#123B67] px-2 py-0.5 rounded font-bold">
                                  {t.category}
                                </span>
                                {inlineEditTicketId === t.id ? (
                                  <input
                                    type="text"
                                    value={inlineEditSection}
                                    onChange={(e) => setInlineEditSection(e.target.value)}
                                    placeholder="Section"
                                    className="w-full mt-1 px-2 py-1 bg-white border border-[#123B67] rounded text-[11px] text-[#0B1F3A]"
                                  />
                                ) : (
                                  <div className="text-[11px] text-[#64748B] mt-0.5">{t.section}</div>
                                )}
                              </td>
                              <td className="p-3.5 font-medium text-[#111827]">{t.raceDay}</td>
                              <td className="p-3.5 font-mono font-bold text-[#0B1F3A]">
                                {inlineEditTicketId === t.id ? (
                                  <div className="space-y-1">
                                    <label className="block text-[9px] font-sans font-bold text-[#64748B] uppercase">
                                      Price ($)
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      step="0.01"
                                      value={inlineEditPrice}
                                      onChange={(e) => setInlineEditPrice(Number(e.target.value))}
                                      className="w-24 px-2 py-1 bg-white border border-[#123B67] rounded text-xs font-mono font-bold text-[#0B1F3A]"
                                    />
                                  </div>
                                ) : (
                                  <>
                                    {formatPrice(t.price)}
                                    <span className="text-[10px] text-[#64748B] block font-normal">
                                      {t.vatIncluded === false
                                        ? `+ ${t.vatRate ?? 5}% VAT`
                                        : `VAT Incl. (${t.vatRate ?? 5}%)`}
                                    </span>
                                  </>
                                )}
                              </td>
                              <td className="p-3.5">
                                {(() => {
                                  const seatSum = computeTicketSeatSummary(t);
                                  if (inlineEditTicketId === t.id) {
                                    return (
                                      <div className="space-y-1.5">
                                        <div className="flex items-center gap-1.5">
                                          <div>
                                            <label className="block text-[9px] font-bold text-[#64748B] uppercase">
                                              Avail Qty
                                            </label>
                                            <input
                                              type="number"
                                              min={0}
                                              value={inlineEditAvailQty}
                                              onChange={(e) => {
                                                const v = Math.max(0, Number(e.target.value) || 0);
                                                setInlineEditAvailQty(v);
                                                if (v > inlineEditCapacity) setInlineEditCapacity(v);
                                              }}
                                              className="w-16 px-2 py-1 bg-white border border-[#15803D] rounded text-xs font-mono font-bold text-[#15803D]"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[9px] font-bold text-[#64748B] uppercase">
                                              Capacity
                                            </label>
                                            <input
                                              type="number"
                                              min={0}
                                              value={inlineEditCapacity}
                                              onChange={(e) =>
                                                setInlineEditCapacity(Math.max(0, Number(e.target.value) || 0))
                                              }
                                              className="w-16 px-2 py-1 bg-white border border-[#CBD5E1] rounded text-xs font-mono font-bold text-[#0B1F3A]"
                                            />
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  }
                                  return (
                                    <div>
                                      <div className="font-mono font-bold text-[#111827]">
                                        {seatSum.availableSeats} / {seatSum.totalSeats}
                                      </div>
                                      <div className="w-24 h-1.5 bg-[#E2E8F0] rounded-full mt-1 overflow-hidden">
                                        <div
                                          className="h-full bg-[#15803D]"
                                          style={{
                                            width: `${Math.min(
                                              100,
                                              (seatSum.availableSeats / Math.max(1, seatSum.totalSeats)) * 100
                                            )}%`,
                                          }}
                                        />
                                      </div>
                                      <div className="mt-1">
                                        {hasActiveSeatBlocks(t) ? (
                                          <span className="inline-block px-1.5 py-0.5 rounded bg-[#0B1F3A]/10 text-[#0B1F3A] font-mono text-[10px] font-bold">
                                            Blocks: {seatSum.groupBreakdownLabel}
                                          </span>
                                        ) : t.isAssignedSeating ? (
                                          <span className="text-[10px] text-[#64748B]">
                                            Reserved (No blocks yet)
                                          </span>
                                        ) : (
                                          <span className="text-[10px] text-[#64748B]">
                                            General Admission
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })()}
                              </td>

                              {/* Status & One-Click Flags Column */}
                              <td className="p-3.5 min-w-[215px]">
                                <div className="space-y-1.5">
                                  {inlineEditTicketId === t.id ? (
                                    <select
                                      value={inlineEditStatus}
                                      onChange={(e) => setInlineEditStatus(e.target.value as any)}
                                      className="w-full px-2 py-1 bg-white border border-[#123B67] rounded text-[11px] font-bold text-[#0B1F3A] cursor-pointer"
                                    >
                                      <option value="available">Available (In Stock)</option>
                                      <option value="low_inventory">Limited Tickets Only</option>
                                      <option value="sold_out">Out of Stock / Sold Out</option>
                                    </select>
                                  ) : (
                                    <select
                                      value={
                                        isOutOfStock
                                          ? 'sold_out'
                                          : isLimitedOnly
                                            ? 'low_inventory'
                                            : 'available'
                                      }
                                      onChange={(e) => {
                                        const nextStatus = e.target.value as
                                          | 'available'
                                          | 'low_inventory'
                                          | 'sold_out';
                                        const labelMap = {
                                          available: 'Status set to Available (In Stock)',
                                          low_inventory: 'Flagged as Limited Tickets Only',
                                          sold_out: 'Flagged as Out of Stock',
                                        };
                                        void handleQuickToggleTicketFlag(
                                          t,
                                          { statusOverride: nextStatus },
                                          labelMap[nextStatus]
                                        );
                                      }}
                                      className={`px-2 py-1 rounded text-[10px] font-bold uppercase border cursor-pointer ${
                                        isOutOfStock
                                          ? 'bg-red-50 text-red-700 border-red-200'
                                          : isLimitedOnly
                                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                                            : 'bg-[#15803D]/10 text-[#15803D] border-[#15803D]/30'
                                      }`}
                                    >
                                      <option value="available">Available (In Stock)</option>
                                      <option value="low_inventory">Limited Tickets Only</option>
                                      <option value="sold_out">Out of Stock / Sold Out</option>
                                    </select>
                                  )}

                                  {/* Quick Flag Toggle Pills */}
                                  <div className="flex flex-wrap items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleQuickToggleTicketFlag(
                                          t,
                                          { limitedTicketsOnly: !isLimitedOnly, outOfStock: false },
                                          !isLimitedOnly
                                            ? 'Flagged Limited Tickets Only'
                                            : 'Cleared Limited Tickets flag'
                                        )
                                      }
                                      title="Toggle 'Limited Tickets Only' badge on storefront"
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border cursor-pointer transition-colors ${
                                        isLimitedOnly
                                          ? 'bg-amber-500 text-white border-amber-600'
                                          : 'bg-white text-[#64748B] border-[#CBD5E1] hover:border-amber-400 hover:text-amber-700'
                                      }`}
                                    >
                                      Limited Only
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleQuickToggleTicketFlag(
                                          t,
                                          { outOfStock: !isOutOfStock },
                                          !isOutOfStock
                                            ? 'Marked Out of Stock'
                                            : 'Restored to In Stock'
                                        )
                                      }
                                      title="Toggle 'Out of Stock' state on storefront"
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border cursor-pointer transition-colors ${
                                        isOutOfStock
                                          ? 'bg-red-600 text-white border-red-700'
                                          : 'bg-white text-[#64748B] border-[#CBD5E1] hover:border-red-400 hover:text-red-600'
                                      }`}
                                    >
                                      Out of Stock
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleQuickToggleTicketFlag(
                                          t,
                                          { sellingFast: !flags.sellingFast },
                                          !flags.sellingFast
                                            ? 'Flagged Selling Fast'
                                            : 'Removed Selling Fast flag'
                                        )
                                      }
                                      title="Toggle 'Selling Fast' badge on storefront"
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border cursor-pointer transition-colors ${
                                        flags.sellingFast
                                          ? 'bg-orange-500 text-white border-orange-600'
                                          : 'bg-white text-[#64748B] border-[#CBD5E1] hover:border-orange-400 hover:text-orange-600'
                                      }`}
                                    >
                                      Selling Fast
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleQuickToggleTicketFlag(
                                          t,
                                          { bestValue: !flags.bestValue },
                                          !flags.bestValue
                                            ? 'Flagged Best Value'
                                            : 'Removed Best Value flag'
                                        )
                                      }
                                      title="Toggle 'Best Value' badge on storefront"
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border cursor-pointer transition-colors ${
                                        flags.bestValue
                                          ? 'bg-[#123B67] text-white border-[#0B1F3A]'
                                          : 'bg-white text-[#64748B] border-[#CBD5E1] hover:border-[#123B67] hover:text-[#123B67]'
                                      }`}
                                    >
                                      Best Value
                                    </button>
                                  </div>
                                </div>
                              </td>

                              <td className="p-3.5 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  {inlineEditTicketId === t.id ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={isSavingInlineTicketId === t.id}
                                        onClick={() => handleSaveInlineTicketEdit(t)}
                                        className="px-2.5 py-1 bg-[#15803D] hover:bg-[#166534] text-white rounded text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                      >
                                        {isSavingInlineTicketId === t.id ? 'Saving...' : 'Save'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setInlineEditTicketId(null)}
                                        className="px-2 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded text-[11px] font-bold cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleStartInlineTicketEdit(t)}
                                      title="Quick Edit Name, Order, Price, Ticket Count & Status"
                                      className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[#15803D] rounded text-[11px] font-bold cursor-pointer"
                                    >
                                      Quick Edit
                                    </button>
                                  )}
                                  <button
                                    onClick={() => {
                                      setSeatInventoryTicketId(t.id);
                                      setTicketSubTab('seat_inventory');
                                    }}
                                    title="Configure Seat Blocks & Individual Seats"
                                    className="px-2.5 py-1 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Layers className="w-3 h-3" />
                                    <span>Seats</span>
                                  </button>
                                  <button
                                    onClick={() => {
                                      const sum = computeTicketSeatSummary(t);
                                      setEditingTicket({
                                        ...t,
                                        availableQuantity: sum.availableSeats,
                                        capacity: Math.max(sum.totalSeats, Number(t.capacity) || 0),
                                      });
                                    }}
                                    title="Full Edit Ticket (Price, Count, Flags, Seats & Details)"
                                    className="px-2.5 py-1 bg-[#123B67] hover:bg-[#1D5288] text-white rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    onClick={() => handleDeleteTicket(t.id, t.name)}
                                    title="Delete Ticket"
                                    className="p-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                /* Issued Passes Registry */
                <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-[#F5F7FA] border-b border-[#E2E8F0] text-[#64748B] font-bold">
                        <th className="p-3.5">Ticket Reference</th>
                        <th className="p-3.5">Attendee</th>
                        <th className="p-3.5">Event & Category</th>
                        <th className="p-3.5">Seat Allocation</th>
                        <th className="p-3.5">Order Ref</th>
                        <th className="p-3.5">Status</th>
                        <th className="p-3.5 text-right">Pass Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {orders.flatMap((o) =>
                        o.tickets.map((t) => (
                          <tr key={t.id} className="hover:bg-[#F5F7FA]">
                            <td className="p-3.5 font-mono font-bold text-[#0B1F3A]">
                              {t.ticketNumber}
                              {t.voidReason && (
                                <div className="text-[10px] text-red-600 font-sans font-normal mt-0.5">
                                  {t.voidReason}
                                </div>
                              )}
                            </td>
                            <td className="p-3.5 font-semibold text-[#111827]">
                              {t.attendeeName}
                            </td>
                            <td className="p-3.5">
                              <div className="font-medium text-[#0B1F3A] truncate max-w-xs">{t.eventName}</div>
                              <div className="text-[11px] text-[#64748B]">{t.category} · {t.raceDay}</div>
                            </td>
                            <td className="p-3.5 font-mono text-[11px] text-[#0B1F3A]">
                              Row {t.row || 'GA'}, Seat {t.seat || 'Open'}
                            </td>
                            <td className="p-3.5 font-mono text-[#123B67] text-[11px]">
                              {o.orderNumber}
                            </td>
                            <td className="p-3.5">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                t.status === 'issued'
                                  ? 'bg-[#15803D]/10 text-[#15803D]'
                                  : t.status === 'void'
                                  ? 'bg-red-50 text-red-600'
                                  : 'bg-amber-50 text-amber-700'
                              }`}>
                                {t.status || 'issued'}
                              </span>
                            </td>
                            <td className="p-3.5 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => navigate(`/verify-ticket/${t.ticketNumber}`)}
                                  title="Verify authenticity publicly"
                                  className="px-2 py-1 bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#123B67] rounded text-[11px] font-semibold cursor-pointer"
                                >
                                  Verify
                                </button>
                                <button
                                  onClick={() => navigate(`/tickets/print/${t.ticketNumber}`)}
                                  title="Print E-Ticket Voucher"
                                  className="px-2 py-1 bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#0B1F3A] rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                                >
                                  <Printer className="w-3 h-3" />
                                  <span>Print</span>
                                </button>
                                {t.status === 'issued' && (
                                  <>
                                    <button
                                      onClick={() => {
                                        const reason = prompt(`Reason for voiding ticket ${t.ticketNumber}:`, 'Customer requested cancellation or refund');
                                        if (reason) {
                                          const res = voidTicket(t.ticketNumber, reason);
                                          showToast(res.message);
                                        }
                                      }}
                                      title="Void this ticket"
                                      className="px-2 py-1 bg-red-50 hover:bg-red-100 text-red-600 rounded text-[11px] font-semibold cursor-pointer"
                                    >
                                      Void
                                    </button>
                                    <button
                                      onClick={() => {
                                        const newName = prompt(`Enter new attendee name for reissued pass (leave blank to keep "${t.attendeeName}"):`, t.attendeeName);
                                        if (newName !== null) {
                                          const res = reissueTicket(t.ticketNumber, newName || t.attendeeName);
                                          showToast(res.message);
                                        }
                                      }}
                                      title="Reissue under new unique token"
                                      className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-[#123B67] rounded text-[11px] font-semibold cursor-pointer"
                                    >
                                      Reissue
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ==========================================
              4. EVENT CATEGORIES & SESSION OPTIONS
             ========================================== */}
          {activeTab === 'categories' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                    Event & Ticket Categories ({categories.length})
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Manage multi-event categories (Formula 1, Concerts, Festivals, Sports, Entertainment, Conferences, Custom) and session/day options.
                  </p>
                </div>

                <button
                  onClick={openAddCategoryModal}
                  className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Category</span>
                </button>
              </div>

              {/* Editable Session / Day Options Manager */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#123B67]" />
                      <h3 className="font-sports font-bold text-base text-[#0B1F3A] uppercase">
                        Session & Pass Duration Options ({raceDayOptions.length})
                      </h3>
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Add, rename, or remove pass duration options (e.g. Single-Day Pass, Weekend Pass, 3-Day Package, VIP Evening Session).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      updateRaceDayOptions([...DEFAULT_RACE_DAY_OPTIONS]);
                      showToast('Reset default Session/Day Options.');
                    }}
                    className="px-3 py-1.5 bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#0B1F3A] rounded-lg text-[11px] font-semibold cursor-pointer self-start sm:self-auto"
                  >
                    Reset Defaults
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {raceDayOptions.map((opt, idx) => (
                    <div
                      key={`${opt}-${idx}`}
                      className="inline-flex items-center gap-1.5 bg-[#F5F7FA] border border-[#CBD5E1] rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      {editingGlobalRaceDayIdx === idx ? (
                        <>
                          <input
                            type="text"
                            value={editingGlobalRaceDayValue}
                            onChange={(e) => setEditingGlobalRaceDayValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveGlobalRaceDayEdit(idx);
                              } else if (e.key === 'Escape') {
                                setEditingGlobalRaceDayIdx(null);
                              }
                            }}
                            className="px-2 py-0.5 bg-white border border-[#123B67] rounded text-xs text-[#0B1F3A] font-semibold w-40 focus:outline-none"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveGlobalRaceDayEdit(idx)}
                            className="text-emerald-700 hover:text-emerald-800 font-bold text-[11px] px-1 cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingGlobalRaceDayIdx(null)}
                            className="text-[#64748B] hover:text-[#0B1F3A] text-[11px] px-1 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="font-semibold text-[#0B1F3A]">{opt}</span>
                          <button
                            type="button"
                            title="Edit Option"
                            onClick={() => {
                              setEditingGlobalRaceDayIdx(idx);
                              setEditingGlobalRaceDayValue(opt);
                            }}
                            className="p-0.5 text-[#123B67] hover:bg-[#E2E8F0] rounded cursor-pointer"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title="Delete Option"
                            onClick={() => handleRemoveGlobalRaceDayOption(opt)}
                            className="p-0.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Add new session or pass option (e.g. Single-Day Pass, Full Festival Pass, VIP Night, Matchday...)"
                    value={globalRaceDayInput}
                    onChange={(e) => setGlobalRaceDayInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddGlobalRaceDayOption();
                      }
                    }}
                    className="flex-1 px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs text-[#111827] focus:border-[#123B67] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddGlobalRaceDayOption}
                    className="px-4 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Option</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {categories.map((cat) => {
                  const count = tickets.filter((t) => t.category === cat.slug).length;
                  const catRaceDays =
                    Array.isArray(cat.raceDayOptions) && cat.raceDayOptions.length > 0
                      ? cat.raceDayOptions
                      : raceDayOptions;
                  return (
                    <div key={cat.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span
                            className="px-2.5 py-1 rounded text-xs font-bold text-white font-mono uppercase"
                            style={{ backgroundColor: cat.badgeColor || '#0B1F3A' }}
                          >
                            {cat.slug}
                          </span>
                          <span className="text-xs text-[#64748B] font-mono">{count} ticket types</span>
                        </div>
                        <div className="flex items-center justify-between mt-2">
                          <h3 className="font-sports font-bold text-base text-[#0B1F3A] uppercase">
                            {cat.name}
                          </h3>
                          {cat.eventType && (
                            <span className="px-2 py-0.5 bg-[#123B67]/10 text-[#123B67] rounded text-[10px] font-bold uppercase">
                              {EVENT_TYPE_LABELS[cat.eventType] || cat.eventType}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#64748B] mt-1.5 leading-relaxed">
                          {cat.description}
                        </p>

                        <div className="mt-3 pt-3 border-t border-[#F1F5F9]">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1.5">
                            Allowed Session / Pass Options ({catRaceDays.length})
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {catRaceDays.map((dayOpt) => (
                              <span
                                key={dayOpt}
                                className="px-2 py-0.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-[10px] font-semibold text-[#0B1F3A]"
                              >
                                {dayOpt}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="mt-5 pt-3 border-t border-[#E2E8F0] flex items-center justify-end gap-2">
                        <button
                          onClick={() => openEditCategoryModal(cat)}
                          className="px-3 py-1 bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#123B67] rounded text-xs font-semibold cursor-pointer"
                        >
                          Edit Category
                        </button>
                        <button
                          onClick={() => handleDeleteCategory(cat.id, cat.name)}
                          className="px-3 py-1 bg-red-50 hover:bg-red-100 text-red-600 rounded text-xs font-semibold cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==========================================
              5. TICKET PACKAGES (Configurable Tiers)
             ========================================== */}
          {activeTab === 'packages' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                    Ticket Packages & Hospitality Tiers ({ticketPackages.length})
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Create and customize reusable ticket packages (Standard, General Admission, Premium, VIP, Gold, Platinum, Hospitality, or custom tiers) with independent package images.
                  </p>
                </div>

                <button
                  onClick={() => {
                    setPackageForm(createEmptyPackageForm(events[0]?.id || ''));
                    setIsAddingPackage(true);
                  }}
                  className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Ticket Package</span>
                </button>
              </div>

              {ticketPackages.length === 0 ? (
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center text-xs text-[#64748B]">
                  <Package className="w-8 h-8 text-[#123B67] mx-auto mb-2 opacity-70" />
                  <p className="font-bold text-sm text-[#0B1F3A]">No Ticket Packages Configured Yet</p>
                  <p className="mt-1 max-w-md mx-auto">
                    Create custom ticket packages (e.g. Paddock Club VIP, Front Row Soundcheck Package, Platinum Lounge) and assign them to events and tickets.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {ticketPackages.map((pkg) => {
                    const assocEvent = events.find((e) => e.id === pkg.eventId);
                    return (
                      <div key={pkg.id} className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs flex flex-col justify-between">
                        <div>
                          {pkg.imageUrl ? (
                            <div className="h-36 bg-[#0B1F3A] overflow-hidden relative">
                              <img src={pkg.imageUrl} alt={pkg.name} className="w-full h-full object-cover" />
                              <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 bg-[#0B1F3A]/90 text-white rounded text-[10px] font-bold uppercase">
                                {pkg.tier}
                              </span>
                            </div>
                          ) : (
                            <div className="h-24 bg-gradient-to-r from-[#0B1F3A] to-[#123B67] p-4 flex items-end justify-between text-white">
                              <span className="px-2 py-0.5 bg-white/15 rounded text-[10px] font-bold uppercase">
                                {pkg.tier}
                              </span>
                              <span className="font-mono text-xs font-bold">{formatPrice(pkg.price)}</span>
                            </div>
                          )}
                          <div className="p-4">
                            <div className="flex items-center justify-between">
                              <h3 className="font-sports font-bold text-base text-[#0B1F3A] uppercase">{pkg.name}</h3>
                              <span className="font-mono font-bold text-sm text-[#123B67]">{formatPrice(pkg.price)}</span>
                            </div>
                            {assocEvent && (
                              <div className="text-[11px] text-[#64748B] mt-0.5">Event: {assocEvent.name}</div>
                            )}
                            <p className="text-xs text-[#64748B] mt-2 line-clamp-2">{pkg.description}</p>

                            {pkg.features.length > 0 && (
                              <div className="mt-3 pt-2 border-t border-[#F1F5F9]">
                                <span className="text-[10px] font-bold uppercase text-[#64748B] block mb-1">
                                  Features ({pkg.features.length})
                                </span>
                                <div className="flex flex-wrap gap-1">
                                  {pkg.features.slice(0, 4).map((f, i) => (
                                    <span key={i} className="px-2 py-0.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-[10px] text-[#0B1F3A]">
                                      {f}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="p-3 bg-[#F5F7FA] border-t border-[#E2E8F0] flex items-center justify-between">
                          <span className="text-[10px] font-mono text-[#64748B]">
                            Stock: {pkg.availableQuantity} · Order #{pkg.displayOrder}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => setEditingPackage(pkg)}
                              className="px-2.5 py-1 bg-white border border-[#E2E8F0] hover:bg-[#E2E8F0] text-[#123B67] rounded text-xs font-semibold cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => handleDeletePackage(pkg.id, pkg.name)}
                              className="px-2.5 py-1 bg-red-50 hover:bg-red-100 text-red-600 rounded text-xs font-semibold cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==========================================
              6. HOMEPAGE HERO BANNERS (Separate from Events)
             ========================================== */}
          {activeTab === 'hero_banners' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                    Homepage Hero Banners ({heroBanners.length})
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Manage the Homepage Hero Carousel independently. Hero banner images are stored and displayed separately from event thumbnails, event banners, and ticket images.
                  </p>
                </div>

                <button
                  onClick={() => {
                    setHeroBannerForm({
                      ...createEmptyHeroBannerForm(),
                      displayOrder: heroBanners.length + 1,
                    });
                    setIsAddingHeroBanner(true);
                  }}
                  className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Hero Banner</span>
                </button>
              </div>

              {heroBanners.length === 0 ? (
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-10 text-center shadow-2xs">
                  <Sparkles className="w-8 h-8 text-[#123B67] mx-auto mb-2.5" />
                  <h3 className="font-sports font-bold text-xl text-[#0B1F3A] uppercase">
                    No Homepage Hero Banners Added Yet
                  </h3>
                  <p className="text-xs text-[#64748B] mt-1 max-w-md mx-auto">
                    Add your hero image (desktop & optional mobile) and hero content (headline title, subtitle badge, promotional description, and CTA button) here to display on the storefront homepage.
                  </p>
                  <button
                    onClick={() => {
                      setHeroBannerForm({
                        ...createEmptyHeroBannerForm(),
                        displayOrder: 1,
                      });
                      setIsAddingHeroBanner(true);
                    }}
                    className="mt-4 px-5 py-2.5 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add First Hero Banner</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {heroBanners
                    .slice()
                    .sort((a, b) => a.displayOrder - b.displayOrder)
                  .map((banner) => {
                    const linkedEvent = events.find((e) => e.id === banner.associatedEventId);
                    return (
                      <div key={banner.id} className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs flex flex-col justify-between">
                        <div>
                          <div className="h-44 bg-[#0B1F3A] relative overflow-hidden">
                            {banner.desktopImage ? (
                              <img
                                src={banner.desktopImage}
                                alt={banner.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-white/60 text-xs">
                                No Desktop Image
                              </div>
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-4 flex flex-col justify-end text-white">
                              <div className="flex items-center justify-between mb-1">
                                <span className="px-2 py-0.5 bg-[#E10600] text-white rounded text-[10px] font-bold uppercase">
                                  Slide #{banner.displayOrder}
                                </span>
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  banner.enabled ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-300'
                                }`}>
                                  {banner.enabled ? 'Enabled' : 'Disabled'}
                                </span>
                              </div>
                              <h3 className="font-sports font-black text-lg uppercase leading-tight">{banner.title}</h3>
                              <p className="text-xs text-white/80 line-clamp-1">{banner.subtitle}</p>
                            </div>
                          </div>

                          <div className="p-4 space-y-2 text-xs">
                            {banner.promotionalText && (
                              <div className="text-[11px] font-semibold text-[#123B67]">
                                Promo Badge: {banner.promotionalText}
                              </div>
                            )}
                            <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                              <span>CTA: <strong className="text-[#0B1F3A]">{banner.ctaLabel}</strong> → <code className="font-mono">{banner.ctaDestination}</code></span>
                              <span>{banner.mobileImage ? 'Desktop + Mobile Img' : 'Desktop Img Only'}</span>
                            </div>
                            {linkedEvent && (
                              <div className="text-[11px] text-[#64748B]">
                                Associated Event: <strong className="text-[#0B1F3A]">{linkedEvent.name}</strong>
                              </div>
                            )}
                            {(banner.startDate || banner.endDate) && (
                              <div className="text-[10px] font-mono text-[#64748B]">
                                Schedule: {banner.startDate || 'Immediate'} → {banner.endDate || 'Ongoing'}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="p-3 bg-[#F5F7FA] border-t border-[#E2E8F0] flex items-center justify-between">
                          <button
                            onClick={() => {
                              toggleHeroBannerEnabled(banner.id);
                              showToast(`Hero banner "${banner.title}" ${banner.enabled ? 'disabled' : 'enabled'}.`);
                            }}
                            className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer ${
                              banner.enabled
                                ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                                : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            }`}
                          >
                            {banner.enabled ? 'Disable Slide' : 'Enable Slide'}
                          </button>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => setEditingHeroBanner(banner)}
                              className="px-3 py-1 bg-white border border-[#E2E8F0] hover:bg-[#E2E8F0] text-[#123B67] rounded text-xs font-semibold cursor-pointer"
                            >
                              Edit Banner
                            </button>
                            <button
                              onClick={() => handleDeleteHeroBanner(banner.id, banner.title)}
                              className="px-3 py-1 bg-red-50 hover:bg-red-100 text-red-600 rounded text-xs font-semibold cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==========================================
              7. MEDIA MANAGEMENT (Independent Asset Registry)
             ========================================== */}
          {activeTab === 'media' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                    Independent Media Management
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Strict separation between Homepage Hero Banners, Event Media (Thumbnail, Listing, Detail Banner, Gallery), Ticket Media (Cover, Package, Gallery), and Ticket Packages.
                  </p>
                </div>

                <label className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs self-start">
                  {uploadingField === 'direct_media_upload' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>{uploadingField === 'direct_media_upload' ? 'Uploading...' : 'Upload New Media Asset'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    className="hidden"
                    disabled={uploadingField !== null}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      void handleCloudinaryUpload(file, 'mastrotickets/events', 'direct_media_upload', (url) => {
                        refreshMediaGallery();
                        navigator.clipboard?.writeText(url).catch(() => {});
                        showToast(`Uploaded: ${url} (copied to clipboard)`);
                      });
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {/* Media Separation Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
                  <div className="text-xs font-bold text-[#0B1F3A] uppercase">1. Homepage Hero Banners</div>
                  <div className="text-2xl font-black text-[#123B67] font-mono mt-1">{heroBanners.length} slides</div>
                  <p className="text-[11px] text-[#64748B] mt-1">Desktop (1920×820px) & Mobile (1080×1350px) images isolated from event cards.</p>
                </div>
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
                  <div className="text-xs font-bold text-[#0B1F3A] uppercase">2. Event Media Slots</div>
                  <div className="text-2xl font-black text-[#123B67] font-mono mt-1">{events.length} events</div>
                  <p className="text-[11px] text-[#64748B] mt-1">Independent Thumbnail, Listing Card, Detail Banner, Venue Map & Gallery per event.</p>
                </div>
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
                  <div className="text-xs font-bold text-[#0B1F3A] uppercase">3. Ticket & Package Media</div>
                  <div className="text-2xl font-black text-[#123B67] font-mono mt-1">{tickets.filter((t) => t.coverImage || t.imageUrl).length} ticket visuals</div>
                  <p className="text-[11px] text-[#64748B] mt-1">Tickets never inherit the event banner image. Each ticket manages its own Cover & Package visual.</p>
                </div>
              </div>

              {/* Uploaded Server Media Files */}
              {localMediaFiles.length > 0 && (
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs">
                  <h3 className="font-sports font-bold text-base text-[#0B1F3A] uppercase mb-3">
                    Uploaded Media Library ({localMediaFiles.length})
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                    {localMediaFiles.map((file) => (
                      <div key={file.url} className="border border-[#E2E8F0] rounded-lg overflow-hidden bg-[#F5F7FA] flex flex-col justify-between">
                        <img src={file.url} alt={file.name} className="w-full h-24 object-cover" />
                        <div className="p-2">
                          <div className="text-[10px] font-mono truncate text-[#0B1F3A]" title={file.name}>{file.name}</div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(file.url);
                              showToast('Image URL copied to clipboard.');
                            }}
                            className="mt-1 w-full py-1 bg-white border border-[#CBD5E1] hover:bg-[#123B67] hover:text-white rounded text-[10px] font-bold cursor-pointer transition-colors"
                          >
                            Copy URL
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==========================================
              8. CUSTOMERS DIRECTORY
             ========================================== */}
          {activeTab === 'customers' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                    Customers Directory ({customerRecords.length})
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Verified ticket buyers, contact details, total spend, and issued pass counts.
                  </p>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search customer name, email, country..."
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#111827] focus:border-[#123B67] focus:outline-none w-64"
                  />
                </div>
              </div>

              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#F5F7FA] border-b border-[#E2E8F0] text-[#64748B] font-bold">
                      <th className="p-3.5">Customer Name</th>
                      <th className="p-3.5">Email & Phone</th>
                      <th className="p-3.5">Country</th>
                      <th className="p-3.5">Orders</th>
                      <th className="p-3.5">Tickets</th>
                      <th className="p-3.5">Total Spend</th>
                      <th className="p-3.5 text-right">Last Purchase</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {customerRecords.map((c) => (
                      <tr key={c.email} className="hover:bg-[#F5F7FA]">
                        <td className="p-3.5 font-bold text-[#0B1F3A]">{c.name}</td>
                        <td className="p-3.5">
                          <div className="font-mono text-[#123B67]">{c.email}</div>
                          <div className="text-[10px] text-[#64748B]">{c.phone}</div>
                        </td>
                        <td className="p-3.5 text-[#111827]">{c.country}</td>
                        <td className="p-3.5 font-mono font-bold">{c.ordersCount}</td>
                        <td className="p-3.5 font-mono">{c.ticketsCount}</td>
                        <td className="p-3.5 font-mono font-bold text-[#15803D]">{formatPrice(c.totalSpent)}</td>
                        <td className="p-3.5 text-right text-[#64748B] font-mono text-[11px]">
                          {new Date(c.lastOrderAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ==========================================
              5. ORDERS & PAYMENTS
             ========================================== */}
          {activeTab === 'orders' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                    Customer Orders & Transactions ({filteredOrders.length})
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Live Stripe Checkout sessions, webhook reconciliation, and automated 2D barcode pass delivery.
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isReconcilingStripe}
                    onClick={async () => {
                      setIsReconcilingStripe(true);
                      const res = await reconcileStripeOrders();
                      setIsReconcilingStripe(false);
                      showToast(res.message);
                    }}
                    className="px-3 py-1.5 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isReconcilingStripe ? 'animate-spin' : ''}`} />
                    <span>Reconcile Stripe</span>
                  </button>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search order #, email, or Stripe ID..."
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#111827] focus:border-[#123B67] focus:outline-none w-64"
                    />
                  </div>
                </div>
              </div>

              {/* Status Filter Chips */}
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'all', label: 'All Orders', count: orders.length },
                  { id: 'confirmed', label: 'Confirmed & Paid', count: orders.filter((o) => o.status === 'confirmed' || o.status === 'paid').length },
                  { id: 'pending_payment', label: 'Pending Payment', count: orders.filter((o) => o.status === 'pending_payment').length },
                  { id: 'payment_failed', label: 'Payment Failed', count: orders.filter((o) => o.status === 'payment_failed').length },
                  { id: 'expired', label: 'Expired', count: orders.filter((o) => o.status === 'expired').length },
                  { id: 'cancelled', label: 'Cancelled', count: orders.filter((o) => o.status === 'cancelled').length },
                  { id: 'refunded', label: 'Refunded', count: orders.filter((o) => o.status === 'refunded').length },
                  { id: 'email_failed', label: 'Email Issue', count: emailJobs.filter((j) => j.status === 'failed').length }
                ].map((chip) => (
                  <button
                    key={chip.id}
                    onClick={() => setOrderStatusFilter(chip.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                      orderStatusFilter === chip.id
                        ? 'bg-[#123B67] text-white shadow-2xs'
                        : 'bg-white border border-[#E2E8F0] text-[#64748B] hover:bg-[#F5F7FA] hover:text-[#0B1F3A]'
                    }`}
                  >
                    <span>{chip.label}</span>
                    <span className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${
                      orderStatusFilter === chip.id ? 'bg-white/20 text-white' : 'bg-[#F5F7FA] text-[#64748B]'
                    }`}>
                      {chip.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* Orders Table */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#F5F7FA] border-b border-[#E2E8F0] text-[#64748B] font-bold">
                      <th className="p-3.5">Order #</th>
                      <th className="p-3.5">Customer</th>
                      <th className="p-3.5">Items</th>
                      <th className="p-3.5">Total & Stripe Ref</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-[#F5F7FA]">
                        <td className="p-3.5">
                          <div className="font-mono font-bold text-[#0B1F3A]">{o.orderNumber}</div>
                          <div className="text-[11px] text-[#64748B]">{new Date(o.createdAt).toLocaleString()}</div>
                        </td>
                        <td className="p-3.5">
                          <div className="font-bold text-[#111827]">{o.customerName}</div>
                          <div className="text-[11px] text-[#64748B] font-mono">{o.customerEmail}</div>
                          <div className="text-[10px] text-[#94A3B8]">{o.customerPhone}</div>
                        </td>
                        <td className="p-3.5">
                          <div className="text-[#111827] font-medium">{o.items.length} item(s)</div>
                          <div className="text-[11px] text-[#64748B] truncate max-w-xs">
                            {o.items.map((i) => i.ticketName).join(', ')}
                          </div>
                        </td>
                        <td className="p-3.5 font-mono">
                          <div className="font-bold text-[#0B1F3A]">{formatPrice(o.total)}</div>
                          <div className="text-[10px] text-[#64748B] font-sans capitalize">
                            {o.paymentMethod || 'Stripe Hosted Checkout'}
                          </div>
                          {(o.paymentId || o.stripeSessionId) && (
                            <div className="text-[10px] text-[#94A3B8] truncate max-w-[160px]" title={o.paymentId || o.stripeSessionId}>
                              {o.paymentId || o.stripeSessionId}
                            </div>
                          )}
                        </td>
                        <td className="p-3.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            o.status === 'confirmed' || o.status === 'paid'
                              ? 'bg-[#15803D]/10 text-[#15803D]'
                              : o.status === 'pending_payment'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-red-50 text-red-600'
                          }`}>
                            {o.status}
                          </span>
                        </td>
                        <td className="p-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => setSelectedOrderDetails(o)}
                              className="px-2.5 py-1 bg-[#123B67] hover:bg-[#1D5288] text-white rounded text-[11px] font-semibold cursor-pointer"
                            >
                              Details
                            </button>
                            {(o.status === 'confirmed' || o.status === 'paid') && (
                              <button
                                onClick={() => handleResendEmail(o.id)}
                                title="Resend confirmation email"
                                className="px-2.5 py-1 bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#0B1F3A] rounded text-[11px] font-semibold cursor-pointer"
                              >
                                Email
                              </button>
                            )}
                            {(o.status === 'confirmed' || o.status === 'paid') && (
                              <button
                                onClick={() => handleTriggerRefund(o.id)}
                                title="Process refund via Stripe"
                                className="px-2.5 py-1 bg-red-50 hover:bg-red-100 text-red-600 rounded text-[11px] font-semibold cursor-pointer"
                              >
                                Refund
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ==========================================
              6. EMAIL WRITING & LOGS
             ========================================== */}
          {activeTab === 'emails' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                    Email Writing & Resend Dispatch Logs ({emailJobs.length})
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Compose official announcements, event schedule notifications, and verify delivered transactional emails.
                  </p>
                </div>

                <button
                  onClick={() => setIsComposingEmail(true)}
                  className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Compose Email</span>
                </button>
              </div>

              {/* Email Jobs Log */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#F5F7FA] border-b border-[#E2E8F0] text-[#64748B] font-bold">
                      <th className="p-3.5">Recipient</th>
                      <th className="p-3.5">Template</th>
                      <th className="p-3.5">Subject</th>
                      <th className="p-3.5">Sent At</th>
                      <th className="p-3.5 text-right">Delivery Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {emailJobs.map((job) => (
                      <tr key={job.id} className="hover:bg-[#F5F7FA]">
                        <td className="p-3.5">
                          <div className="font-bold text-[#0B1F3A]">{job.recipientName}</div>
                          <div className="font-mono text-[#64748B] text-[11px]">{job.recipientEmail}</div>
                        </td>
                        <td className="p-3.5">
                          <span className="font-mono text-[10px] uppercase bg-[#123B67]/10 text-[#123B67] px-2 py-0.5 rounded font-bold">
                            {job.template}
                          </span>
                        </td>
                        <td className="p-3.5 text-[#111827] max-w-sm">
                          <div className="font-semibold truncate">{job.subject}</div>
                          {job.bodyText && (
                            <div className="text-[11px] text-[#64748B] truncate mt-0.5">{job.bodyText}</div>
                          )}
                        </td>
                        <td className="p-3.5 text-[#64748B] font-mono text-[11px]">
                          {new Date(job.sentAt).toLocaleString()}
                        </td>
                        <td className="p-3.5 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase inline-flex items-center gap-1 ${
                              job.status === 'delivered' ? 'bg-[#15803D]/10 text-[#15803D]' : 'bg-red-50 text-red-600'
                            }`}>
                              {job.status === 'delivered' ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                              <span>{job.status}</span>
                            </span>
                            <button
                              onClick={() => {
                                const res = retryEmailJob(job.id);
                                showToast(res.message);
                              }}
                              className="px-2 py-0.5 bg-[#F5F7FA] hover:bg-[#E2E8F0] border border-[#E2E8F0] text-[#123B67] rounded text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <RefreshCw className="w-2.5 h-2.5" />
                              <span>Retry</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ==========================================
              7. DISCOUNTS & PROMO CODES
             ========================================== */}
          {activeTab === 'discounts' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                    Promotional Discounts ({discounts.length})
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Manage promo codes, coupon percentages, expiration dates, and usage limits.
                  </p>
                </div>

                <button
                  onClick={() => setIsAddingDiscount(true)}
                  className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Discount</span>
                </button>
              </div>

              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#F5F7FA] border-b border-[#E2E8F0] text-[#64748B] font-bold">
                      <th className="p-3.5">Promo Code</th>
                      <th className="p-3.5">Benefit</th>
                      <th className="p-3.5">Min Spend</th>
                      <th className="p-3.5">Usage</th>
                      <th className="p-3.5">Valid Until</th>
                      <th className="p-3.5 text-right">State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {discounts.map((disc) => (
                      <tr key={disc.id} className="hover:bg-[#F5F7FA]">
                        <td className="p-3.5">
                          <span className="font-mono font-bold text-sm text-[#0B1F3A] bg-[#F5F7FA] border border-[#E2E8F0] px-2.5 py-1 rounded">
                            {disc.code}
                          </span>
                        </td>
                        <td className="p-3.5 font-bold text-[#15803D]">
                          {disc.discountPercent ? `${disc.discountPercent}% OFF` : `$${disc.discountAmount} OFF`}
                        </td>
                        <td className="p-3.5 font-mono text-[#64748B]">{formatPrice(disc.minSpend)}</td>
                        <td className="p-3.5 font-mono">
                          {disc.usedCount} / {disc.maxUsage}
                        </td>
                        <td className="p-3.5 text-[#64748B]">{disc.validUntil}</td>
                        <td className="p-3.5 text-right">
                          <button
                            onClick={() => toggleDiscountActive(disc.id)}
                            className={`px-3 py-1 rounded text-xs font-bold uppercase transition-colors cursor-pointer ${
                              disc.active
                                ? 'bg-[#15803D]/10 text-[#15803D] hover:bg-[#15803D]/20'
                                : 'bg-slate-100 text-[#64748B] hover:bg-slate-200'
                            }`}
                          >
                            {disc.active ? 'Active' : 'Disabled'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ==========================================
              8. AUDIT SECURITY LOG
             ========================================== */}
          {activeTab === 'audit' && (
            <div className="space-y-6 max-w-6xl">
              <div>
                <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                  Administrative Audit Logs ({auditLogs.length})
                </h2>
                <p className="text-xs text-[#64748B] mt-1">
                  Immutable chronological audit record of ticket changes, price modifications, and refunds.
                </p>
              </div>

              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#F5F7FA] border-b border-[#E2E8F0] text-[#64748B] font-bold">
                      <th className="p-3.5">Timestamp</th>
                      <th className="p-3.5">Action</th>
                      <th className="p-3.5">Target Record</th>
                      <th className="p-3.5">Change Summary</th>
                      <th className="p-3.5 text-right">Actor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#F5F7FA]">
                        <td className="p-3.5 text-[#64748B] font-mono text-[11px]">
                          {new Date(log.timestamp).toLocaleString()}
                        </td>
                        <td className="p-3.5">
                          <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#123B67]/10 text-[#123B67]">
                            {log.action}
                          </span>
                        </td>
                        <td className="p-3.5 font-mono text-[#0B1F3A] font-semibold">{log.targetRecord}</td>
                        <td className="p-3.5 text-[#111827] max-w-md">{log.changeSummary}</td>
                        <td className="p-3.5 text-right font-mono text-[11px] text-[#64748B]">
                          {log.actorEmail}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ==========================================
              INVENTORY LEDGER (Double-entry mutation log)
             ========================================== */}
          {activeTab === 'ledger' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide flex items-center gap-2">
                    <span>Inventory Ledger & Mutation Audit</span>
                    <span className="text-xs font-mono font-normal text-[#64748B]">({inventoryLedger.length} events)</span>
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Immutable double-entry inventory ledger recording reservations, payment deductions, stock releases, and promoter adjustments.
                  </p>
                </div>
              </div>

              {/* Ledger Table */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#F5F7FA] border-b border-[#E2E8F0] text-[#64748B] font-bold">
                      <th className="p-3.5">Timestamp</th>
                      <th className="p-3.5">Mutation Type</th>
                      <th className="p-3.5">Ticket Allocation</th>
                      <th className="p-3.5">Stock Delta</th>
                      <th className="p-3.5">Balance</th>
                      <th className="p-3.5">Reference ID</th>
                      <th className="p-3.5">Audit Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {inventoryLedger.map((mut) => (
                      <tr key={mut.id} className="hover:bg-[#F5F7FA]">
                        <td className="p-3.5 font-mono text-[#64748B] text-[11px] whitespace-nowrap">
                          {new Date(mut.timestamp).toLocaleString()}
                        </td>
                        <td className="p-3.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase font-mono ${
                            mut.type === 'PAYMENT_CONFIRMED_DEDUCTED'
                              ? 'bg-[#123B67]/10 text-[#123B67]'
                              : mut.type === 'REFUND_RESTOCKED'
                              ? 'bg-[#15803D]/10 text-[#15803D]'
                              : mut.type === 'ADMIN_ADJUSTED'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-slate-100 text-[#64748B]'
                          }`}>
                            {mut.type}
                          </span>
                        </td>
                        <td className="p-3.5 font-bold text-[#0B1F3A]">
                          {mut.ticketName}
                        </td>
                        <td className="p-3.5 font-mono font-bold">
                          <span className={mut.quantityDelta < 0 ? 'text-red-600' : 'text-[#15803D]'}>
                            {mut.quantityDelta > 0 ? `+${mut.quantityDelta}` : mut.quantityDelta}
                          </span>
                        </td>
                        <td className="p-3.5 font-mono text-[#64748B] text-[11px] whitespace-nowrap">
                          {mut.previousStock} &rarr; <strong className="text-[#0B1F3A]">{mut.newStock}</strong>
                        </td>
                        <td className="p-3.5 font-mono text-[#123B67] font-semibold text-[11px]">
                          {mut.referenceId}
                        </td>
                        <td className="p-3.5 text-[#64748B] max-w-xs text-[11px]">
                          {mut.notes}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ==========================================
              9. SYSTEM & API HEALTH
             ========================================== */}
          {activeTab === 'system' && (
            <div className="space-y-6 max-w-4xl">
              <div>
                <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                  System Architecture & Integration Health
                </h2>
                <p className="text-xs text-[#64748B] mt-1">
                  Active connection statuses for cloud database, payment gateway, and transactional mail.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-sm text-[#0B1F3A]">Stripe Payments Engine</span>
                    <span className="px-2 py-0.5 rounded bg-[#15803D]/10 text-[#15803D] text-[10px] font-bold uppercase">
                      Operational
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B]">
                    Instant tokenized checkout, Apple Pay & Google Pay authorization with zero foreign currency fees.
                  </p>
                </div>

                <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-sm text-[#0B1F3A]">Resend Transactional Mail</span>
                    <span className="px-2 py-0.5 rounded bg-[#15803D]/10 text-[#15803D] text-[10px] font-bold uppercase">
                      Connected
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B]">
                    Barcoded e-ticket vouchers and tax invoices dispatched via promoter SMTP relay.
                  </p>
                </div>

                <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-sm text-[#0B1F3A]">Cloud Firestore Sync</span>
                    <span className="px-2 py-0.5 rounded bg-[#15803D]/10 text-[#15803D] text-[10px] font-bold uppercase">
                      Synced
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B]">
                    Real-time grandstand seat availability locking and high-concurrency order ledger.
                  </p>
                </div>

                <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-sm text-[#0B1F3A]">Corporate HQ &amp; Multi-Event Operations</span>
                    <span className="px-2 py-0.5 rounded bg-[#15803D]/10 text-[#15803D] text-[10px] font-bold uppercase">
                      Active
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B]">
                    Trusted Event &amp; Sports Ticket Reseller · Global Live Event Ticketing &amp; Hospitality Operations (USD $ Checkout).
                  </p>
                </div>
              </div>
            </div>
          )}

        </main>
      </div>

      {/* ====================================================
          MODAL: ADD NEW EVENT
         ==================================================== */}
      {isAddingEvent && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-4xl w-full p-6 text-xs text-[#111827] shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <div>
                <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase">
                  Create Dynamic Event
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  Configure basic info, event schedule, venue location, and independent media assets
                </p>
              </div>
              <button onClick={() => setIsAddingEvent(false)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateEvent} className="space-y-5">
              {/* SECTION 1: BASIC INFORMATION */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
                <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                  1. Basic Event Information
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[#64748B] font-bold mb-1">Event Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="Enter event title"
                      value={eventForm.name}
                      onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Event Slug (URL)</label>
                    <input
                      type="text"
                      placeholder="auto-generated-from-name"
                      value={eventForm.slug}
                      onChange={(e) => setEventForm({ ...eventForm, slug: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Event Category Type *</label>
                    <select
                      value={eventForm.eventType}
                      onChange={(e) => {
                        const nextType = e.target.value as EventTypeKind;
                        setEventForm({
                          ...eventForm,
                          eventType: nextType,
                          categoryName: EVENT_TYPE_LABELS[nextType] || 'Custom Event',
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                    >
                      {(Object.keys(EVENT_TYPE_LABELS) as EventTypeKind[]).map((typeKey) => (
                        <option key={typeKey} value={typeKey}>
                          {EVENT_TYPE_LABELS[typeKey]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Category Display Label</label>
                    <input
                      type="text"
                      placeholder="e.g. Formula 1 & Motorsports, Live Concert"
                      value={eventForm.categoryName}
                      onChange={(e) => setEventForm({ ...eventForm, categoryName: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Event Organizer / Promoter</label>
                    <input
                      type="text"
                      placeholder="Official Promoter / Organizer"
                      value={eventForm.organizer}
                      onChange={(e) => setEventForm({ ...eventForm, organizer: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[#64748B] font-bold mb-1">Event Subtitle / Official Tagline</label>
                    <input
                      type="text"
                      placeholder="Official subtitle or tour name"
                      value={eventForm.subtitle}
                      onChange={(e) => setEventForm({ ...eventForm, subtitle: e.target.value, officialTitle: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Starting Price ($)</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={eventForm.startingPrice}
                      onChange={(e) => setEventForm({ ...eventForm, startingPrice: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Event Status</label>
                    <select
                      value={eventForm.status}
                      onChange={(e) => setEventForm({ ...eventForm, status: e.target.value as any })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                    >
                      <option value="published">Published (Live)</option>
                      <option value="draft">Draft (Hidden)</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Short Summary Description (For Cards & Previews)</label>
                  <input
                    type="text"
                    placeholder="Concise 1-2 sentence summary for event cards"
                    value={eventForm.shortDescription}
                    onChange={(e) => setEventForm({ ...eventForm, shortDescription: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Full Event Description</label>
                  <textarea
                    rows={3}
                    placeholder="Detailed event overview, highlights, and attendance information..."
                    value={eventForm.description}
                    onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="evt-featured"
                      checked={eventForm.featured}
                      onChange={(e) => setEventForm({ ...eventForm, featured: e.target.checked })}
                      className="rounded text-[#123B67] accent-[#123B67]"
                    />
                    <label htmlFor="evt-featured" className="text-[#0B1F3A] font-bold cursor-pointer">
                      Mark as Featured Event on Homepage
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-[#64748B] font-bold">Display Order:</label>
                    <input
                      type="number"
                      value={eventForm.displayOrder}
                      onChange={(e) => setEventForm({ ...eventForm, displayOrder: Number(e.target.value) })}
                      className="w-20 px-2.5 py-1 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 2: SCHEDULE & SESSIONS */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
                <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                  2. Event Schedule & Sessions
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Display Date Label *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Oct 18 - Oct 20, 2026"
                      value={eventForm.dates}
                      onChange={(e) => setEventForm({ ...eventForm, dates: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Start Date</label>
                    <input
                      type="date"
                      value={eventForm.startDate}
                      onChange={(e) => setEventForm({ ...eventForm, startDate: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">End Date</label>
                    <input
                      type="date"
                      value={eventForm.endDate}
                      onChange={(e) => setEventForm({ ...eventForm, endDate: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Start Time</label>
                    <input
                      type="time"
                      value={eventForm.startTime}
                      onChange={(e) => setEventForm({ ...eventForm, startTime: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">End Time</label>
                    <input
                      type="time"
                      value={eventForm.endTime}
                      onChange={(e) => setEventForm({ ...eventForm, endTime: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Time Zone</label>
                    <input
                      type="text"
                      placeholder="UTC, GST (UTC+4), EST, CET..."
                      value={eventForm.timezone}
                      onChange={(e) => setEventForm({ ...eventForm, timezone: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                {/* Custom Multi-Day / Session Schedule Entries */}
                <div className="pt-2">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-[#0B1F3A] text-xs">
                      Multi-Day / Session Schedule ({eventForm.schedule.length} Days)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEventForm({
                          ...eventForm,
                          schedule: [
                            ...eventForm.schedule,
                            {
                              day: `Day ${eventForm.schedule.length + 1}`,
                              date: eventForm.startDate || 'TBA',
                              sessions: [{ name: 'Main Session / Gates Open', time: '18:00', type: 'race' }],
                            },
                          ],
                        })
                      }
                      className="px-2.5 py-1 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Schedule Day</span>
                    </button>
                  </div>
                  {eventForm.schedule.map((dayItem, dIdx) => (
                    <div key={dIdx} className="p-3 bg-white border border-[#E2E8F0] rounded-lg mb-2 space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="Day Label (e.g. Day 1 / Friday)"
                          value={dayItem.day}
                          onChange={(e) => {
                            const next = [...eventForm.schedule];
                            next[dIdx] = { ...next[dIdx], day: e.target.value };
                            setEventForm({ ...eventForm, schedule: next });
                          }}
                          className="px-2.5 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs font-bold"
                        />
                        <input
                          type="text"
                          placeholder="Date (e.g. Oct 18)"
                          value={dayItem.date}
                          onChange={(e) => {
                            const next = [...eventForm.schedule];
                            next[dIdx] = { ...next[dIdx], date: e.target.value };
                            setEventForm({ ...eventForm, schedule: next });
                          }}
                          className="px-2.5 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...eventForm.schedule];
                            next[dIdx] = {
                              ...next[dIdx],
                              sessions: [...next[dIdx].sessions, { name: '', time: '', type: 'race' }],
                            };
                            setEventForm({ ...eventForm, schedule: next });
                          }}
                          className="px-2 py-1 bg-blue-50 text-[#123B67] rounded font-bold text-[10px] cursor-pointer"
                        >
                          + Session
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEventForm({
                              ...eventForm,
                              schedule: eventForm.schedule.filter((_, i) => i !== dIdx),
                            })
                          }
                          className="ml-auto text-red-600 hover:bg-red-50 p-1 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="space-y-1.5 pl-2 border-l-2 border-[#E2E8F0]">
                        {dayItem.sessions.map((sess, sIdx) => (
                          <div key={sIdx} className="flex items-center gap-2">
                            <input
                              type="text"
                              placeholder="Session / Performance Name"
                              value={sess.name}
                              onChange={(e) => {
                                const next = [...eventForm.schedule];
                                const nextSessions = [...next[dIdx].sessions];
                                nextSessions[sIdx] = { ...nextSessions[sIdx], name: e.target.value };
                                next[dIdx] = { ...next[dIdx], sessions: nextSessions };
                                setEventForm({ ...eventForm, schedule: next });
                              }}
                              className="flex-1 px-2 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                            />
                            <input
                              type="text"
                              placeholder="Time (e.g. 19:30 - 22:00)"
                              value={sess.time}
                              onChange={(e) => {
                                const next = [...eventForm.schedule];
                                const nextSessions = [...next[dIdx].sessions];
                                nextSessions[sIdx] = { ...nextSessions[sIdx], time: e.target.value };
                                next[dIdx] = { ...next[dIdx], sessions: nextSessions };
                                setEventForm({ ...eventForm, schedule: next });
                              }}
                              className="w-36 px-2 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const next = [...eventForm.schedule];
                                next[dIdx] = {
                                  ...next[dIdx],
                                  sessions: next[dIdx].sessions.filter((_, i) => i !== sIdx),
                                };
                                setEventForm({ ...eventForm, schedule: next });
                              }}
                              className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* SECTION 3: LOCATION & VENUE */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
                <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                  3. Venue & Location Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Venue / Arena / Circuit *</label>
                    <input
                      type="text"
                      required
                      placeholder="Venue Name"
                      value={eventForm.venueName || eventForm.circuit}
                      onChange={(e) =>
                        setEventForm({ ...eventForm, venueName: e.target.value, circuit: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">City *</label>
                    <input
                      type="text"
                      required
                      placeholder="City"
                      value={eventForm.city || eventForm.location}
                      onChange={(e) =>
                        setEventForm({ ...eventForm, city: e.target.value, location: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Country *</label>
                    <input
                      type="text"
                      required
                      placeholder="Country"
                      value={eventForm.country}
                      onChange={(e) => setEventForm({ ...eventForm, country: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Icon / Flag Emoji</label>
                    <input
                      type="text"
                      placeholder="🌍"
                      value={eventForm.flag}
                      onChange={(e) => setEventForm({ ...eventForm, flag: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Full Street Address</label>
                    <input
                      type="text"
                      placeholder="Full venue street address"
                      value={eventForm.fullAddress}
                      onChange={(e) => setEventForm({ ...eventForm, fullAddress: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Google Maps URL</label>
                    <input
                      type="text"
                      placeholder="https://maps.google.com/..."
                      value={eventForm.googleMapsUrl}
                      onChange={(e) => setEventForm({ ...eventForm, googleMapsUrl: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 4: INDEPENDENT MEDIA MANAGEMENT */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-4">
                <div>
                  <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider">
                    4. Independent Event Media Management
                  </div>
                  <p className="text-[11px] text-[#64748B]">
                    Each image slot is stored independently. Do not reuse the homepage hero banner here.
                  </p>
                </div>

                {/* 4A: Event Detail / Banner Image */}
                <div className="space-y-1.5">
                  <label className="block text-[#0B1F3A] font-bold">
                    Event Detail Page Banner Image (1920 × 820 px · 16:9 Widescreen)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold cursor-pointer shrink-0">
                      {uploadingField === 'add_event_banner' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>{uploadingField === 'add_event_banner' ? 'Uploading...' : 'Upload Detail Banner'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          void handleCloudinaryUpload(file, 'mastrotickets/events', 'add_event_banner', (url) => {
                            setEventForm((prev) => ({ ...prev, detailBannerImage: url, banner: url }));
                          });
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <input
                      type="text"
                      placeholder="https://res.cloudinary.com/... (Event Detail Banner URL)"
                      value={eventForm.detailBannerImage || eventForm.banner}
                      onChange={(e) => setEventForm({ ...eventForm, detailBannerImage: e.target.value, banner: e.target.value })}
                      className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                {/* 4B: Event Thumbnail Image & Listing Image */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-[#0B1F3A] font-bold">
                      Event Thumbnail Image (800 × 600 px · 4:3 Card)
                    </label>
                    <div className="flex gap-2">
                      <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold cursor-pointer shrink-0">
                        {uploadingField === 'add_event_thumb' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          className="hidden"
                          disabled={uploadingField !== null}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            void handleCloudinaryUpload(file, 'mastrotickets/events', 'add_event_thumb', (url) => {
                              setEventForm((prev) => ({ ...prev, thumbnailImage: url }));
                            });
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="Independent Thumbnail URL"
                        value={eventForm.thumbnailImage}
                        onChange={(e) => setEventForm({ ...eventForm, thumbnailImage: e.target.value })}
                        className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[#0B1F3A] font-bold">
                      Event Listing Card Image (800 × 500 px · 16:10)
                    </label>
                    <div className="flex gap-2">
                      <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold cursor-pointer shrink-0">
                        {uploadingField === 'add_event_listing' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          className="hidden"
                          disabled={uploadingField !== null}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            void handleCloudinaryUpload(file, 'mastrotickets/events', 'add_event_listing', (url) => {
                              setEventForm((prev) => ({ ...prev, listingImage: url }));
                            });
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="Independent Listing Image URL"
                        value={eventForm.listingImage}
                        onChange={(e) => setEventForm({ ...eventForm, listingImage: e.target.value })}
                        className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* 4C: Venue / Seating Map Image */}
                <div className="space-y-1.5">
                  <label className="block text-[#0B1F3A] font-bold">
                    Venue / Seating Layout Map Image (Optional · 1200 × 800 px)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold cursor-pointer shrink-0">
                      {uploadingField === 'add_event_venue_map' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>Upload Venue Map</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          void handleCloudinaryUpload(file, 'mastrotickets/events', 'add_event_venue_map', (url) => {
                            setEventForm((prev) => ({ ...prev, circuitMapSvg: url }));
                          });
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <input
                      type="text"
                      placeholder="https://res.cloudinary.com/... (Venue or Seating Map URL)"
                      value={eventForm.circuitMapSvg || ''}
                      onChange={(e) => setEventForm({ ...eventForm, circuitMapSvg: e.target.value })}
                      className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                {/* 4D: Optional Event Gallery Images */}
                <div className="space-y-1.5">
                  <label className="block text-[#0B1F3A] font-bold">
                    Event Gallery Images ({(eventForm.galleryImages || []).length})
                  </label>
                  <div className="flex gap-2">
                    <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold cursor-pointer shrink-0">
                      {uploadingField === 'add_event_gallery' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>Upload Gallery Photo</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          void handleCloudinaryUpload(file, 'mastrotickets/events', 'add_event_gallery', (url) => {
                            setEventForm((prev) => ({
                              ...prev,
                              galleryImages: [...(prev.galleryImages || []), url],
                            }));
                          });
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <input
                      type="text"
                      placeholder="Or paste image URL and click Add"
                      value={newEventGalleryUrl}
                      onChange={(e) => setNewEventGalleryUrl(e.target.value)}
                      className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newEventGalleryUrl.trim()) return;
                        setEventForm({
                          ...eventForm,
                          galleryImages: [...(eventForm.galleryImages || []), newEventGalleryUrl.trim()],
                        });
                        setNewEventGalleryUrl('');
                      }}
                      className="px-3 py-2 bg-[#123B67] text-white rounded-lg font-bold text-xs cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                  {(eventForm.galleryImages || []).length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {(eventForm.galleryImages || []).map((imgUrl, idx) => (
                        <div key={idx} className="relative group w-20 h-14 rounded-lg overflow-hidden border border-[#E2E8F0]">
                          <img src={imgUrl} alt="" className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() =>
                              setEventForm({
                                ...eventForm,
                                galleryImages: (eventForm.galleryImages || []).filter((_, i) => i !== idx),
                              })
                            }
                            className="absolute top-0.5 right-0.5 bg-red-600 text-white rounded-full p-0.5 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {uploadError && <p className="text-[11px] text-red-600 font-medium">{uploadError}</p>}
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setIsAddingEvent(false)}
                  className="px-4 py-2 border border-[#E2E8F0] rounded-lg font-bold text-[#64748B] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer shadow-xs"
                >
                  Create Event
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================
          MODAL: EDIT EVENT
         ==================================================== */}
      {editingEvent && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-4xl w-full p-6 text-xs text-[#111827] shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <div>
                <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase">
                  Edit Event: {editingEvent.name}
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  Update event details, schedule, venue location, and independent media assets
                </p>
              </div>
              <button onClick={() => setEditingEvent(null)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="space-y-5">
              {/* SECTION 1: BASIC INFO */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
                <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                  1. Basic Event Information
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[#64748B] font-bold mb-1">Event Name *</label>
                    <input
                      type="text"
                      required
                      value={editingEvent.name}
                      onChange={(e) => setEditingEvent({ ...editingEvent, name: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Event Slug</label>
                    <input
                      type="text"
                      value={editingEvent.slug}
                      onChange={(e) => setEditingEvent({ ...editingEvent, slug: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Event Category Type</label>
                    <select
                      value={editingEvent.eventType || 'motorsport'}
                      onChange={(e) => {
                        const nextType = e.target.value as EventTypeKind;
                        setEditingEvent({
                          ...editingEvent,
                          eventType: nextType,
                          categoryName: EVENT_TYPE_LABELS[nextType] || editingEvent.categoryName,
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                    >
                      {(Object.keys(EVENT_TYPE_LABELS) as EventTypeKind[]).map((typeKey) => (
                        <option key={typeKey} value={typeKey}>
                          {EVENT_TYPE_LABELS[typeKey]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Category Display Label</label>
                    <input
                      type="text"
                      value={editingEvent.categoryName || ''}
                      onChange={(e) => setEditingEvent({ ...editingEvent, categoryName: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Event Organizer</label>
                    <input
                      type="text"
                      value={editingEvent.organizer || ''}
                      onChange={(e) => setEditingEvent({ ...editingEvent, organizer: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[#64748B] font-bold mb-1">Event Subtitle</label>
                    <input
                      type="text"
                      value={editingEvent.subtitle || editingEvent.officialTitle || ''}
                      onChange={(e) =>
                        setEditingEvent({
                          ...editingEvent,
                          subtitle: e.target.value,
                          officialTitle: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Starting Price ($)</label>
                    <input
                      type="number"
                      required
                      value={editingEvent.startingPrice}
                      onChange={(e) => setEditingEvent({ ...editingEvent, startingPrice: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Status</label>
                    <select
                      value={editingEvent.status}
                      onChange={(e) => setEditingEvent({ ...editingEvent, status: e.target.value as any })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                    >
                      <option value="published">Published</option>
                      <option value="draft">Draft</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Short Summary Description</label>
                  <input
                    type="text"
                    value={editingEvent.shortDescription || ''}
                    onChange={(e) => setEditingEvent({ ...editingEvent, shortDescription: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Full Description</label>
                  <textarea
                    rows={3}
                    value={editingEvent.description}
                    onChange={(e) => setEditingEvent({ ...editingEvent, description: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="edit-evt-featured"
                      checked={editingEvent.featured}
                      onChange={(e) => setEditingEvent({ ...editingEvent, featured: e.target.checked })}
                      className="rounded text-[#123B67] accent-[#123B67]"
                    />
                    <label htmlFor="edit-evt-featured" className="text-[#0B1F3A] font-bold cursor-pointer">
                      Mark as Featured Event on Homepage
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-[#64748B] font-bold">Display Order:</label>
                    <input
                      type="number"
                      value={editingEvent.displayOrder ?? 1}
                      onChange={(e) => setEditingEvent({ ...editingEvent, displayOrder: Number(e.target.value) })}
                      className="w-20 px-2.5 py-1 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 2: SCHEDULE */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
                <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                  2. Event Schedule & Sessions
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Dates Display Label *</label>
                    <input
                      type="text"
                      required
                      value={editingEvent.dates}
                      onChange={(e) => setEditingEvent({ ...editingEvent, dates: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Start Date</label>
                    <input
                      type="date"
                      value={editingEvent.startDate || ''}
                      onChange={(e) => setEditingEvent({ ...editingEvent, startDate: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">End Date</label>
                    <input
                      type="date"
                      value={editingEvent.endDate || ''}
                      onChange={(e) => setEditingEvent({ ...editingEvent, endDate: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Start Time</label>
                    <input
                      type="time"
                      value={editingEvent.startTime || ''}
                      onChange={(e) => setEditingEvent({ ...editingEvent, startTime: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">End Time</label>
                    <input
                      type="time"
                      value={editingEvent.endTime || ''}
                      onChange={(e) => setEditingEvent({ ...editingEvent, endTime: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Time Zone</label>
                    <input
                      type="text"
                      value={editingEvent.timezone || 'UTC'}
                      onChange={(e) => setEditingEvent({ ...editingEvent, timezone: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                {/* Multi-Day Schedule Editor */}
                <div className="pt-2">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-[#0B1F3A] text-xs">
                      Multi-Day / Session Schedule ({(editingEvent.schedule || []).length} Days)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingEvent({
                          ...editingEvent,
                          schedule: [
                            ...(editingEvent.schedule || []),
                            {
                              day: `Day ${(editingEvent.schedule || []).length + 1}`,
                              date: editingEvent.startDate || 'TBA',
                              sessions: [{ name: 'Main Session', time: '18:00', type: 'race' }],
                            },
                          ],
                        })
                      }
                      className="px-2.5 py-1 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Schedule Day</span>
                    </button>
                  </div>
                  {(editingEvent.schedule || []).map((dayItem, dIdx) => (
                    <div key={dIdx} className="p-3 bg-white border border-[#E2E8F0] rounded-lg mb-2 space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={dayItem.day}
                          onChange={(e) => {
                            const next = [...(editingEvent.schedule || [])];
                            next[dIdx] = { ...next[dIdx], day: e.target.value };
                            setEditingEvent({ ...editingEvent, schedule: next });
                          }}
                          className="px-2.5 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs font-bold"
                        />
                        <input
                          type="text"
                          value={dayItem.date}
                          onChange={(e) => {
                            const next = [...(editingEvent.schedule || [])];
                            next[dIdx] = { ...next[dIdx], date: e.target.value };
                            setEditingEvent({ ...editingEvent, schedule: next });
                          }}
                          className="px-2.5 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...(editingEvent.schedule || [])];
                            next[dIdx] = {
                              ...next[dIdx],
                              sessions: [...next[dIdx].sessions, { name: '', time: '', type: 'race' }],
                            };
                            setEditingEvent({ ...editingEvent, schedule: next });
                          }}
                          className="px-2 py-1 bg-blue-50 text-[#123B67] rounded font-bold text-[10px] cursor-pointer"
                        >
                          + Session
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingEvent({
                              ...editingEvent,
                              schedule: (editingEvent.schedule || []).filter((_, i) => i !== dIdx),
                            })
                          }
                          className="ml-auto text-red-600 hover:bg-red-50 p-1 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="space-y-1.5 pl-2 border-l-2 border-[#E2E8F0]">
                        {dayItem.sessions.map((sess, sIdx) => (
                          <div key={sIdx} className="flex items-center gap-2">
                            <input
                              type="text"
                              value={sess.name}
                              onChange={(e) => {
                                const next = [...(editingEvent.schedule || [])];
                                const nextSessions = [...next[dIdx].sessions];
                                nextSessions[sIdx] = { ...nextSessions[sIdx], name: e.target.value };
                                next[dIdx] = { ...next[dIdx], sessions: nextSessions };
                                setEditingEvent({ ...editingEvent, schedule: next });
                              }}
                              className="flex-1 px-2 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                            />
                            <input
                              type="text"
                              value={sess.time}
                              onChange={(e) => {
                                const next = [...(editingEvent.schedule || [])];
                                const nextSessions = [...next[dIdx].sessions];
                                nextSessions[sIdx] = { ...nextSessions[sIdx], time: e.target.value };
                                next[dIdx] = { ...next[dIdx], sessions: nextSessions };
                                setEditingEvent({ ...editingEvent, schedule: next });
                              }}
                              className="w-36 px-2 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const next = [...(editingEvent.schedule || [])];
                                next[dIdx] = {
                                  ...next[dIdx],
                                  sessions: next[dIdx].sessions.filter((_, i) => i !== sIdx),
                                };
                                setEditingEvent({ ...editingEvent, schedule: next });
                              }}
                              className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* SECTION 3: LOCATION */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
                <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                  3. Venue & Location Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Venue Name *</label>
                    <input
                      type="text"
                      required
                      value={editingEvent.venueName || editingEvent.circuit}
                      onChange={(e) =>
                        setEditingEvent({ ...editingEvent, venueName: e.target.value, circuit: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">City *</label>
                    <input
                      type="text"
                      required
                      value={editingEvent.city || editingEvent.location}
                      onChange={(e) =>
                        setEditingEvent({ ...editingEvent, city: e.target.value, location: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Country *</label>
                    <input
                      type="text"
                      required
                      value={editingEvent.country}
                      onChange={(e) => setEditingEvent({ ...editingEvent, country: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Flag Emoji</label>
                    <input
                      type="text"
                      value={editingEvent.flag}
                      onChange={(e) => setEditingEvent({ ...editingEvent, flag: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Full Address</label>
                    <input
                      type="text"
                      value={editingEvent.fullAddress || ''}
                      onChange={(e) => setEditingEvent({ ...editingEvent, fullAddress: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Google Maps URL</label>
                    <input
                      type="text"
                      value={editingEvent.googleMapsUrl || ''}
                      onChange={(e) => setEditingEvent({ ...editingEvent, googleMapsUrl: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 4: INDEPENDENT MEDIA MANAGEMENT */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-4">
                <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                  4. Independent Event Media Assets
                </div>

                {/* Detail Banner */}
                <div className="space-y-1.5">
                  <label className="block text-[#0B1F3A] font-bold">
                    Event Detail Page Banner Image (1920 × 820 px)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold cursor-pointer shrink-0">
                      {uploadingField === 'edit_event_banner' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>Upload Detail Banner</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          void handleCloudinaryUpload(file, 'mastrotickets/events', 'edit_event_banner', (url) => {
                            setEditingEvent((prev) => (prev ? { ...prev, detailBannerImage: url, banner: url } : prev));
                          });
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <input
                      type="text"
                      value={editingEvent.detailBannerImage || editingEvent.banner || ''}
                      onChange={(e) =>
                        setEditingEvent({ ...editingEvent, detailBannerImage: e.target.value, banner: e.target.value })
                      }
                      className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                {/* Thumbnail & Listing Images */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-[#0B1F3A] font-bold">Event Thumbnail Image (800 × 600 px)</label>
                    <div className="flex gap-2">
                      <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold cursor-pointer shrink-0">
                        {uploadingField === 'edit_event_thumb' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          className="hidden"
                          disabled={uploadingField !== null}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            void handleCloudinaryUpload(file, 'mastrotickets/events', 'edit_event_thumb', (url) => {
                              setEditingEvent((prev) => (prev ? { ...prev, thumbnailImage: url } : prev));
                            });
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="Independent Thumbnail URL"
                        value={editingEvent.thumbnailImage || ''}
                        onChange={(e) => setEditingEvent({ ...editingEvent, thumbnailImage: e.target.value })}
                        className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[#0B1F3A] font-bold">Event Listing Image (800 × 500 px)</label>
                    <div className="flex gap-2">
                      <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold cursor-pointer shrink-0">
                        {uploadingField === 'edit_event_listing' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          className="hidden"
                          disabled={uploadingField !== null}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            void handleCloudinaryUpload(file, 'mastrotickets/events', 'edit_event_listing', (url) => {
                              setEditingEvent((prev) => (prev ? { ...prev, listingImage: url } : prev));
                            });
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="Independent Listing URL"
                        value={editingEvent.listingImage || ''}
                        onChange={(e) => setEditingEvent({ ...editingEvent, listingImage: e.target.value })}
                        className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Venue Map */}
                <div className="space-y-1.5">
                  <label className="block text-[#0B1F3A] font-bold">Venue / Seating Map Image (1200 × 800 px)</label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold cursor-pointer shrink-0">
                      {uploadingField === 'edit_event_venue_map' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>Upload Venue Map</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          void handleCloudinaryUpload(file, 'mastrotickets/events', 'edit_event_venue_map', (url) => {
                            setEditingEvent((prev) => (prev ? { ...prev, circuitMapSvg: url } : prev));
                          });
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <input
                      type="text"
                      value={editingEvent.circuitMapSvg || ''}
                      onChange={(e) => setEditingEvent({ ...editingEvent, circuitMapSvg: e.target.value })}
                      className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                    {editingEvent.circuitMapSvg && (
                      <button
                        type="button"
                        onClick={() => setEditingEvent({ ...editingEvent, circuitMapSvg: '' })}
                        className="px-2.5 py-2 bg-red-50 text-red-600 rounded-lg font-bold text-xs cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {/* Event Gallery Images */}
                <div className="space-y-1.5">
                  <label className="block text-[#0B1F3A] font-bold">
                    Event Gallery Images ({(editingEvent.galleryImages || []).length})
                  </label>
                  <div className="flex gap-2">
                    <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold cursor-pointer shrink-0">
                      {uploadingField === 'edit_event_gallery' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>Upload Gallery Photo</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          void handleCloudinaryUpload(file, 'mastrotickets/events', 'edit_event_gallery', (url) => {
                            setEditingEvent((prev) =>
                              prev ? { ...prev, galleryImages: [...(prev.galleryImages || []), url] } : prev
                            );
                          });
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <input
                      type="text"
                      placeholder="Paste gallery image URL"
                      value={editEventGalleryUrl}
                      onChange={(e) => setEditEventGalleryUrl(e.target.value)}
                      className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!editEventGalleryUrl.trim()) return;
                        setEditingEvent({
                          ...editingEvent,
                          galleryImages: [...(editingEvent.galleryImages || []), editEventGalleryUrl.trim()],
                        });
                        setEditEventGalleryUrl('');
                      }}
                      className="px-3 py-2 bg-[#123B67] text-white rounded-lg font-bold text-xs cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                  {(editingEvent.galleryImages || []).length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {(editingEvent.galleryImages || []).map((imgUrl, idx) => (
                        <div key={idx} className="relative group w-20 h-14 rounded-lg overflow-hidden border border-[#E2E8F0]">
                          <img src={imgUrl} alt="" className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() =>
                              setEditingEvent({
                                ...editingEvent,
                                galleryImages: (editingEvent.galleryImages || []).filter((_, i) => i !== idx),
                              })
                            }
                            className="absolute top-0.5 right-0.5 bg-red-600 text-white rounded-full p-0.5 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {uploadError && <p className="text-[11px] text-red-600 font-medium">{uploadError}</p>}
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setEditingEvent(null)}
                  className="px-4 py-2 border border-[#E2E8F0] rounded-lg font-bold text-[#64748B] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer shadow-xs"
                >
                  Save Event Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================
          MODAL: ADD NEW TICKET (3-SECTION DYNAMIC SYSTEM)
         ==================================================== */}
      {isAddingTicket && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-4xl w-full p-6 text-xs text-[#111827] shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <div>
                <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase">
                  Create Dynamic Ticket Pass
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  Section 1: Ticket Info & Media · Section 2: Details, Features & Pricing · Section 3: Package & Category-Specific Fields
                </p>
              </div>
              <button onClick={() => setIsAddingTicket(false)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTicket} className="space-y-5">
              {/* SECTION 1 — TICKET INFORMATION & INDEPENDENT MEDIA */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
                <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                  Section 1 — Ticket Information & Independent Media
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Associated Event *</label>
                    <select
                      value={ticketForm.eventId || events[0]?.id || ''}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        const ev = events.find((item) => item.id === nextId);
                        setTicketForm({
                          ...ticketForm,
                          eventId: nextId,
                          eventType: ev?.eventType || ticketForm.eventType,
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                    >
                      {events.map((evt) => (
                        <option key={evt.id} value={evt.id}>
                          {evt.name} ({EVENT_TYPE_LABELS[evt.eventType || 'motorsport']})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[#64748B] font-bold mb-1">Ticket Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="Enter ticket pass title"
                      value={ticketForm.name}
                      onChange={(e) => setTicketForm({ ...ticketForm, name: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Ticket Category</label>
                    <select
                      value={ticketForm.category}
                      onChange={(e) => {
                        const nextCategory = e.target.value as TicketCategory;
                        const allowedDays = getRaceDayOptionsForCategory(nextCategory);
                        setTicketForm({
                          ...ticketForm,
                          category: nextCategory,
                          raceDay: allowedDays.includes(ticketForm.raceDay) ? ticketForm.raceDay : (allowedDays[0] || 'Full Event Pass'),
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.slug}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Ticket Type / Tier</label>
                    <input
                      type="text"
                      placeholder="Standard, General Admission, VIP, Gold, Platinum..."
                      value={ticketForm.ticketType}
                      onChange={(e) => setTicketForm({ ...ticketForm, ticketType: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Session / Day Option</label>
                    <select
                      value={ticketForm.raceDay}
                      onChange={(e) => setTicketForm({ ...ticketForm, raceDay: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                    >
                      {Array.from(new Set([...getRaceDayOptionsForCategory(ticketForm.category), ...(ticketForm.raceDay ? [ticketForm.raceDay] : [])])).map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Section / Zone (Optional)</label>
                    <input
                      type="text"
                      placeholder="Optional section, stand, or zone"
                      value={ticketForm.section}
                      onChange={(e) => setTicketForm({ ...ticketForm, section: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                {/* Independent Ticket Cover Image & Package Image */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="space-y-1.5">
                    <label className="block text-[#0B1F3A] font-bold">
                      Independent Ticket Cover Image (800 × 500 px)
                    </label>
                    <div className="flex gap-2">
                      <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold cursor-pointer shrink-0">
                        {uploadingField === 'add_ticket_image' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          className="hidden"
                          disabled={uploadingField !== null}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            void handleCloudinaryUpload(file, 'mastrotickets/tickets', 'add_ticket_image', (url) => {
                              setTicketForm((prev) => ({ ...prev, coverImage: url, imageUrl: url }));
                            });
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="Independent Ticket Cover URL"
                        value={ticketForm.coverImage || ticketForm.imageUrl}
                        onChange={(e) => setTicketForm({ ...ticketForm, coverImage: e.target.value, imageUrl: e.target.value })}
                        className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-[#0B1F3A] font-bold">
                      Independent Ticket Package Image (Optional · 800 × 500 px)
                    </label>
                    <div className="flex gap-2">
                      <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold cursor-pointer shrink-0">
                        {uploadingField === 'add_ticket_pkg_image' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          className="hidden"
                          disabled={uploadingField !== null}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            void handleCloudinaryUpload(file, 'mastrotickets/tickets', 'add_ticket_pkg_image', (url) => {
                              setTicketForm((prev) => ({ ...prev, packageImage: url }));
                            });
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="Independent Package Image URL"
                        value={ticketForm.packageImage}
                        onChange={(e) => setTicketForm({ ...ticketForm, packageImage: e.target.value })}
                        className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 2 — TICKET DETAILS, FEATURES, BENEFITS & PRICING */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
                <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                  Section 2 — Ticket Details, Editable Features & Pricing
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Short Description</label>
                    <input
                      type="text"
                      placeholder="Concise summary shown on ticket card"
                      value={ticketForm.shortDescription}
                      onChange={(e) => setTicketForm({ ...ticketForm, shortDescription: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Access & Gate Information</label>
                    <input
                      type="text"
                      placeholder="e.g. Gate 3 Fast-Track Entry, Digital QR Transfer"
                      value={ticketForm.accessInfo}
                      onChange={(e) => setTicketForm({ ...ticketForm, accessInfo: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Full Ticket Description</label>
                  <textarea
                    rows={2}
                    placeholder="Detailed description of view, experience, and ticket inclusions..."
                    value={ticketForm.description}
                    onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>

                {/* Editable Features & Benefits Lists */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2">
                    <label className="block text-[#0B1F3A] font-bold">
                      Ticket Features ({ticketForm.features.length})
                    </label>
                    <div className="space-y-1.5 max-h-32 overflow-y-auto">
                      {ticketForm.features.map((feat, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={feat}
                            onChange={(e) => {
                              const next = [...ticketForm.features];
                              next[idx] = e.target.value;
                              setTicketForm({ ...ticketForm, features: next });
                            }}
                            className="flex-1 px-2 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setTicketForm({
                                ...ticketForm,
                                features: ticketForm.features.filter((_, i) => i !== idx),
                              })
                            }
                            className="text-red-600 hover:bg-red-50 p-1 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="Add feature..."
                        value={newFeatureInput}
                        onChange={(e) => setNewFeatureInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && newFeatureInput.trim()) {
                            e.preventDefault();
                            setTicketForm({ ...ticketForm, features: [...ticketForm.features, newFeatureInput.trim()] });
                            setNewFeatureInput('');
                          }
                        }}
                        className="flex-1 px-2.5 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newFeatureInput.trim()) return;
                          setTicketForm({ ...ticketForm, features: [...ticketForm.features, newFeatureInput.trim()] });
                          setNewFeatureInput('');
                        }}
                        className="px-2.5 py-1 bg-[#0B1F3A] text-white rounded font-bold text-xs cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>
                  </div>

                  <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2">
                    <label className="block text-[#0B1F3A] font-bold">
                      Ticket Benefits / Perks ({ticketForm.benefits.length})
                    </label>
                    <div className="space-y-1.5 max-h-32 overflow-y-auto">
                      {ticketForm.benefits.map((ben, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={ben}
                            onChange={(e) => {
                              const next = [...ticketForm.benefits];
                              next[idx] = e.target.value;
                              setTicketForm({ ...ticketForm, benefits: next });
                            }}
                            className="flex-1 px-2 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setTicketForm({
                                ...ticketForm,
                                benefits: ticketForm.benefits.filter((_, i) => i !== idx),
                              })
                            }
                            className="text-red-600 hover:bg-red-50 p-1 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="Add VIP benefit or perk..."
                        value={newBenefitInput}
                        onChange={(e) => setNewBenefitInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && newBenefitInput.trim()) {
                            e.preventDefault();
                            setTicketForm({ ...ticketForm, benefits: [...ticketForm.benefits, newBenefitInput.trim()] });
                            setNewBenefitInput('');
                          }
                        }}
                        className="flex-1 px-2.5 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newBenefitInput.trim()) return;
                          setTicketForm({ ...ticketForm, benefits: [...ticketForm.benefits, newBenefitInput.trim()] });
                          setNewBenefitInput('');
                        }}
                        className="px-2.5 py-1 bg-[#123B67] text-white rounded font-bold text-xs cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                </div>

                {/* Pricing, VAT & Inventory */}
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-1">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Price ($) *</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={ticketForm.price}
                      onChange={(e) => setTicketForm({ ...ticketForm, price: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Available Qty *</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={ticketForm.availableQuantity}
                      onChange={(e) => {
                        const avail = Math.max(0, Number(e.target.value) || 0);
                        setTicketForm({
                          ...ticketForm,
                          availableQuantity: avail,
                          capacity: Math.max(ticketForm.capacity, avail),
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Total Capacity *</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={ticketForm.capacity}
                      onChange={(e) => setTicketForm({ ...ticketForm, capacity: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Max Per Order</label>
                    <input
                      type="number"
                      min="1"
                      value={ticketForm.maxPerOrder}
                      onChange={(e) => setTicketForm({ ...ticketForm, maxPerOrder: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Status & Stock Mode</label>
                    <select
                      value={ticketForm.status}
                      onChange={(e) => {
                        const nextStatus = e.target.value as 'available' | 'low_inventory' | 'sold_out';
                        const updated = applyTicketFlags(ticketForm, { statusOverride: nextStatus });
                        setTicketForm(updated);
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer font-bold text-[#0B1F3A]"
                    >
                      <option value="available">Available (In Stock)</option>
                      <option value="low_inventory">Limited Tickets Only</option>
                      <option value="sold_out">Out of Stock / Sold Out</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Storefront Order (#)</label>
                    <input
                      type="number"
                      min="1"
                      value={ticketForm.displayOrder}
                      onChange={(e) => setTicketForm({ ...ticketForm, displayOrder: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs font-mono font-bold"
                    />
                  </div>
                </div>

                {/* Storefront Flags & Availability Options (Create Ticket) */}
                {(() => {
                  const formFlags = getTicketFlags(ticketForm);
                  return (
                    <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-[#0B1F3A] uppercase flex items-center gap-1.5">
                          <Flag className="w-3.5 h-3.5 text-[#123B67]" />
                          <span>Ticket Flags & Storefront Visibility Options</span>
                        </span>
                        <span className="text-[10px] text-[#64748B]">
                          Click to toggle badges & stock flags on the event page
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50/70 text-amber-900 font-bold text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ticketForm.status === 'low_inventory' || formFlags.limitedTicketsOnly}
                            onChange={(e) =>
                              setTicketForm(
                                applyTicketFlags(ticketForm, {
                                  limitedTicketsOnly: e.target.checked,
                                  ...(e.target.checked ? { outOfStock: false } : {}),
                                })
                              )
                            }
                            className="rounded accent-amber-600"
                          />
                          <span>Flag: Limited Tickets Only</span>
                        </label>

                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-red-300 bg-red-50/70 text-red-900 font-bold text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ticketForm.status === 'sold_out' || formFlags.outOfStock}
                            onChange={(e) =>
                              setTicketForm(
                                applyTicketFlags(ticketForm, {
                                  outOfStock: e.target.checked,
                                })
                              )
                            }
                            className="rounded accent-red-600"
                          />
                          <span>Flag: Out of Stock / Sold Out</span>
                        </label>

                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-orange-300 bg-orange-50/70 text-orange-900 font-bold text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formFlags.sellingFast}
                            onChange={(e) =>
                              setTicketForm(
                                applyTicketFlags(ticketForm, {
                                  sellingFast: e.target.checked,
                                })
                              )
                            }
                            className="rounded accent-orange-600"
                          />
                          <span>Flag: Selling Fast</span>
                        </label>

                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#123B67]/30 bg-[#123B67]/5 text-[#0B1F3A] font-bold text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formFlags.bestValue}
                            onChange={(e) =>
                              setTicketForm(
                                applyTicketFlags(ticketForm, {
                                  bestValue: e.target.checked,
                                })
                              )
                            }
                            className="rounded accent-[#123B67]"
                          />
                          <span>Flag: Best Value</span>
                        </label>

                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-700 font-bold text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formFlags.hideWhenOutOfStock}
                            onChange={(e) =>
                              setTicketForm(
                                applyTicketFlags(ticketForm, {
                                  hideWhenOutOfStock: e.target.checked,
                                })
                              )
                            }
                            className="rounded accent-slate-700"
                          />
                          <span>Hide from Storefront when Out of Stock</span>
                        </label>
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3 bg-white border border-[#E2E8F0] rounded-lg items-center">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="addVatIncluded"
                      checked={ticketForm.vatIncluded ?? true}
                      onChange={(e) => setTicketForm({ ...ticketForm, vatIncluded: e.target.checked })}
                      className="w-4 h-4 rounded accent-[#123B67] cursor-pointer"
                    />
                    <label htmlFor="addVatIncluded" className="font-bold text-[#0B1F3A] cursor-pointer">
                      VAT Included
                    </label>
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">VAT Rate (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={ticketForm.vatRate ?? 5}
                      onChange={(e) => setTicketForm({ ...ticketForm, vatRate: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Sale Start Date</label>
                    <input
                      type="date"
                      value={ticketForm.saleStartDate}
                      onChange={(e) => setTicketForm({ ...ticketForm, saleStartDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Sale End Date</label>
                    <input
                      type="date"
                      value={ticketForm.saleEndDate}
                      onChange={(e) => setTicketForm({ ...ticketForm, saleEndDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                    />
                  </div>
                </div>
                {!ticketForm.vatIncluded && ticketForm.price > 0 && (
                  <p className="text-[11px] text-[#15803D] font-bold">
                    VAT Excluded Preview: Base ${ticketForm.price.toFixed(2)} + {ticketForm.vatRate || 5}% VAT = ${(ticketForm.price * (1 + (ticketForm.vatRate || 5) / 100)).toFixed(2)} Total
                  </p>
                )}

                {/* Automatic Seat Block Configuration Option inside Create Ticket */}
                <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#0B1F3A] block">
                        Seating & Automatic Seat Block Allocation
                      </span>
                      <span className="text-[11px] text-[#64748B]">
                        Customers never pick seat numbers manually. Reserved seating tickets automatically allocate contiguous seats from configured seat blocks.
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 bg-[#F5F7FA] p-1 rounded-lg border border-[#E2E8F0]">
                      <button
                        type="button"
                        onClick={() => setTicketForm({ ...ticketForm, isAssignedSeating: true })}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold uppercase cursor-pointer ${
                          ticketForm.isAssignedSeating
                            ? 'bg-[#0B1F3A] text-white'
                            : 'text-[#64748B]'
                        }`}
                      >
                        Reserved Seating
                      </button>
                      <button
                        type="button"
                        onClick={() => setTicketForm({ ...ticketForm, isAssignedSeating: false })}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold uppercase cursor-pointer ${
                          !ticketForm.isAssignedSeating
                            ? 'bg-[#123B67] text-white'
                            : 'text-[#64748B]'
                        }`}
                      >
                        General Admission
                      </button>
                    </div>
                  </div>

                  {ticketForm.isAssignedSeating && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                          Initial Seat Block Group Combination (Optional · e.g. 2 + 2 + 4 + 2)
                        </label>
                        <input
                          type="text"
                          value={initialSeatBlockPattern}
                          onChange={(e) => setInitialSeatBlockPattern(e.target.value)}
                          placeholder="e.g. 2 + 2 + 4 + 2 or 4 + 2 + 2 (leave blank to configure later)"
                          className="w-full px-3 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs font-mono font-bold text-[#0B1F3A]"
                        />
                      </div>
                      <div className="flex items-end gap-1.5 flex-wrap">
                        {['2 + 2 + 4 + 2', '2 + 2 + 2 + 2', '4 + 2 + 2', '6 + 3 + 2'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setInitialSeatBlockPattern(preset)}
                            className="px-2 py-1 bg-[#F5F7FA] hover:bg-[#E2E8F0] border border-[#CBD5E1] rounded text-[11px] font-mono font-bold text-[#0B1F3A] cursor-pointer"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* SECTION 3 — PACKAGE CONFIGURATION & DYNAMIC CATEGORY-SPECIFIC FIELDS */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5">
                  <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider">
                    Section 3 — Package Configuration & Dynamic Category-Specific Fields
                  </div>
                  <select
                    value={ticketForm.eventType}
                    onChange={(e) => setTicketForm({ ...ticketForm, eventType: e.target.value as EventTypeKind })}
                    className="px-2.5 py-1 bg-white border border-[#123B67] rounded-lg text-xs font-bold text-[#123B67] cursor-pointer"
                  >
                    {(Object.keys(EVENT_TYPE_LABELS) as EventTypeKind[]).map((k) => (
                      <option key={k} value={k}>Schema: {EVENT_TYPE_LABELS[k]}</option>
                    ))}
                  </select>
                </div>

                {/* Package Association */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Link Reusable Ticket Package</label>
                    <select
                      value={ticketForm.packageId}
                      onChange={(e) => {
                        const pkgId = e.target.value;
                        const pkg = ticketPackages.find((p) => p.id === pkgId);
                        setTicketForm({
                          ...ticketForm,
                          packageId: pkgId,
                          packageName: pkg?.name || ticketForm.packageName,
                          packageDescription: pkg?.description || ticketForm.packageDescription,
                          packageImage: pkg?.imageUrl || ticketForm.packageImage,
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                    >
                      <option value="">— Custom / Standalone Ticket —</option>
                      {ticketPackages.map((pkg) => (
                        <option key={pkg.id} value={pkg.id}>{pkg.name} ({pkg.tier})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Custom Package Title</label>
                    <input
                      type="text"
                      placeholder="e.g. Gold VIP Hospitality Package"
                      value={ticketForm.packageName}
                      onChange={(e) => setTicketForm({ ...ticketForm, packageName: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Package Summary</label>
                    <input
                      type="text"
                      placeholder="Package tier overview"
                      value={ticketForm.packageDescription}
                      onChange={(e) => setTicketForm({ ...ticketForm, packageDescription: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                {/* A. MOTORSPORT FIELDS */}
                {ticketForm.eventType === 'motorsport' && (
                  <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2.5">
                    <div className="text-[11px] font-bold text-[#123B67] uppercase">Formula 1 & Motorsport Specific Attributes</div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <input
                        type="text"
                        placeholder="Race Weekend Day (e.g. Fri-Sun)"
                        value={ticketForm.motorsportDetails.raceWeekendDay || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, motorsportDetails: { ...ticketForm.motorsportDetails, raceWeekendDay: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <select
                        value={ticketForm.motorsportDetails.sessionType || 'Full Weekend'}
                        onChange={(e) => setTicketForm({ ...ticketForm, motorsportDetails: { ...ticketForm.motorsportDetails, sessionType: e.target.value as any } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs cursor-pointer"
                      >
                        <option value="Full Weekend">Full Weekend</option>
                        <option value="Practice">Practice</option>
                        <option value="Qualifying">Qualifying</option>
                        <option value="Sprint">Sprint</option>
                        <option value="Main Race">Main Race</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Grandstand Name"
                        value={ticketForm.motorsportDetails.grandstand || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, motorsportDetails: { ...ticketForm.motorsportDetails, grandstand: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Seating Section / Turn"
                        value={ticketForm.motorsportDetails.seatingSection || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, motorsportDetails: { ...ticketForm.motorsportDetails, seatingSection: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Seat Info (Numbered / Covered)"
                        value={ticketForm.motorsportDetails.seatInfo || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, motorsportDetails: { ...ticketForm.motorsportDetails, seatInfo: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Hospitality Access"
                        value={ticketForm.motorsportDetails.hospitalityAccess || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, motorsportDetails: { ...ticketForm.motorsportDetails, hospitalityAccess: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Paddock / Pit Lane Access"
                        value={ticketForm.motorsportDetails.paddockAccess || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, motorsportDetails: { ...ticketForm.motorsportDetails, paddockAccess: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Package Inclusions"
                        value={ticketForm.motorsportDetails.packageInclusions || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, motorsportDetails: { ...ticketForm.motorsportDetails, packageInclusions: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* B. CONCERT FIELDS */}
                {ticketForm.eventType === 'concert' && (
                  <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2.5">
                    <div className="text-[11px] font-bold text-[#123B67] uppercase">Concert Specific Attributes</div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <input
                        type="text"
                        placeholder="Artist / Performer Lineup"
                        value={ticketForm.concertDetails.artistInfo || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, concertDetails: { ...ticketForm.concertDetails, artistInfo: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="date"
                        value={ticketForm.concertDetails.performanceDate || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, concertDetails: { ...ticketForm.concertDetails, performanceDate: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Performance Time (e.g. 20:30)"
                        value={ticketForm.concertDetails.performanceTime || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, concertDetails: { ...ticketForm.concertDetails, performanceTime: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <select
                        value={ticketForm.concertDetails.seatingMode || 'standing'}
                        onChange={(e) => setTicketForm({ ...ticketForm, concertDetails: { ...ticketForm.concertDetails, seatingMode: e.target.value as any } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs cursor-pointer"
                      >
                        <option value="standing">Standing Floor</option>
                        <option value="seated">Reserved Seated</option>
                        <option value="mixed">Mixed Standing / Seated</option>
                      </select>
                      <select
                        value={ticketForm.concertDetails.accessTier || 'general_admission'}
                        onChange={(e) => setTicketForm({ ...ticketForm, concertDetails: { ...ticketForm.concertDetails, accessTier: e.target.value as any } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs cursor-pointer"
                      >
                        <option value="general_admission">General Admission</option>
                        <option value="front_row">Golden Circle / Front Row</option>
                        <option value="vip_access">VIP Access</option>
                        <option value="hospitality">VIP Hospitality Suite</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Seating Section / Arena Block"
                        value={ticketForm.concertDetails.seatingSection || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, concertDetails: { ...ticketForm.concertDetails, seatingSection: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Age Restrictions (e.g. 16+, All Ages)"
                        value={ticketForm.concertDetails.ageRestrictions || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, concertDetails: { ...ticketForm.concertDetails, ageRestrictions: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Entry Gate / Package Inclusions"
                        value={ticketForm.concertDetails.packageInclusions || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, concertDetails: { ...ticketForm.concertDetails, packageInclusions: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* C. FESTIVAL FIELDS */}
                {ticketForm.eventType === 'festival' && (
                  <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2.5">
                    <div className="text-[11px] font-bold text-[#123B67] uppercase">Music Festival Specific Attributes</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        placeholder="Festival Day (e.g. Full Weekend, Day 1)"
                        value={ticketForm.festivalDetails.festivalDay || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, festivalDetails: { ...ticketForm.festivalDetails, festivalDay: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <select
                        value={ticketForm.festivalDetails.passDuration || 'multi_day'}
                        onChange={(e) => setTicketForm({ ...ticketForm, festivalDetails: { ...ticketForm.festivalDetails, passDuration: e.target.value as any } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs cursor-pointer"
                      >
                        <option value="single_day">Single-Day Pass</option>
                        <option value="multi_day">Multi-Day Pass</option>
                      </select>
                      <select
                        value={ticketForm.festivalDetails.passTier || 'general_admission'}
                        onChange={(e) => setTicketForm({ ...ticketForm, festivalDetails: { ...ticketForm.festivalDetails, passTier: e.target.value as any } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs cursor-pointer"
                      >
                        <option value="general_admission">General Admission</option>
                        <option value="weekend_pass">Weekend Pass</option>
                        <option value="vip_pass">VIP Pass</option>
                        <option value="hospitality">Backstage / Hospitality</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Camping Access (Included / Not Included)"
                        value={ticketForm.festivalDetails.campingAccess || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, festivalDetails: { ...ticketForm.festivalDetails, campingAccess: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Fast-Track Entry"
                        value={ticketForm.festivalDetails.fastTrackEntry || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, festivalDetails: { ...ticketForm.festivalDetails, fastTrackEntry: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Package Inclusions"
                        value={ticketForm.festivalDetails.packageInclusions || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, festivalDetails: { ...ticketForm.festivalDetails, packageInclusions: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* D. SPORTS EVENTS FIELDS */}
                {ticketForm.eventType === 'sports' && (
                  <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2.5">
                    <div className="text-[11px] font-bold text-[#123B67] uppercase">Sports Event Specific Attributes</div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <input
                        type="text"
                        placeholder="Home Team / Player 1"
                        value={ticketForm.sportsDetails.homeTeam || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, sportsDetails: { ...ticketForm.sportsDetails, homeTeam: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Away Team / Player 2"
                        value={ticketForm.sportsDetails.awayTeam || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, sportsDetails: { ...ticketForm.sportsDetails, awayTeam: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Competition / League"
                        value={ticketForm.sportsDetails.competition || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, sportsDetails: { ...ticketForm.sportsDetails, competition: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="date"
                        value={ticketForm.sportsDetails.matchDate || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, sportsDetails: { ...ticketForm.sportsDetails, matchDate: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Match Time (e.g. 20:00)"
                        value={ticketForm.sportsDetails.matchTime || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, sportsDetails: { ...ticketForm.sportsDetails, matchTime: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Stand / Tribune"
                        value={ticketForm.sportsDetails.stand || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, sportsDetails: { ...ticketForm.sportsDetails, stand: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Section / Block / Row"
                        value={ticketForm.sportsDetails.section || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, sportsDetails: { ...ticketForm.sportsDetails, section: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Hospitality Package"
                        value={ticketForm.sportsDetails.hospitalityPackage || ''}
                        onChange={(e) => setTicketForm({ ...ticketForm, sportsDetails: { ...ticketForm.sportsDetails, hospitalityPackage: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* E. DYNAMIC CUSTOM ATTRIBUTES (All event types, especially Entertainment/Conferences/Exhibitions/Other) */}
                <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#0B1F3A] uppercase">
                      Custom Ticket Attributes (
                      {ticketForm.customAttributes.filter((a) => !isInternalFlagAttribute(a)).length}
                      )
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setTicketForm({
                          ...ticketForm,
                          customAttributes: [...ticketForm.customAttributes, { label: '', value: '' }],
                        })
                      }
                      className="px-2.5 py-1 bg-[#0B1F3A] text-white rounded font-bold text-[10px] cursor-pointer"
                    >
                      + Add Custom Field
                    </button>
                  </div>
                  {ticketForm.customAttributes.map((attr, idx) => {
                    if (isInternalFlagAttribute(attr)) return null;
                    return (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="Field Label (e.g. Dress Code, Speaker Hall)"
                          value={attr.label}
                          onChange={(e) => {
                            const next = [...ticketForm.customAttributes];
                            next[idx] = { ...next[idx], label: e.target.value };
                            setTicketForm({ ...ticketForm, customAttributes: next });
                          }}
                          className="w-1/3 px-2.5 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs font-bold"
                        />
                        <input
                          type="text"
                          placeholder="Field Value"
                          value={attr.value}
                          onChange={(e) => {
                            const next = [...ticketForm.customAttributes];
                            next[idx] = { ...next[idx], value: e.target.value };
                            setTicketForm({ ...ticketForm, customAttributes: next });
                          }}
                          className="flex-1 px-2.5 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setTicketForm({
                              ...ticketForm,
                              customAttributes: ticketForm.customAttributes.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-red-600 p-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setIsAddingTicket(false)}
                  className="px-4 py-2 border border-[#E2E8F0] rounded-lg font-bold text-[#64748B] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer shadow-xs"
                >
                  Create Ticket Pass
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================
          MODAL: FULL EDIT TICKET (ALL 3 SECTIONS EDITABLE)
         ==================================================== */}
      {editingTicket && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-4xl w-full p-6 text-xs text-[#111827] shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <div>
                <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase">
                  Full Edit Ticket: {editingTicket.name}
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  Modify all ticket information, independent images, features, benefits, package config, and category-specific fields
                </p>
              </div>
              <button onClick={() => setEditingTicket(null)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTicket} className="space-y-5">
              {/* SECTION 1 — TICKET INFO & MEDIA */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
                <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                  Section 1 — Ticket Information & Independent Media
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Associated Event *</label>
                    <select
                      value={editingTicket.eventId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        const ev = events.find((item) => item.id === nextId);
                        setEditingTicket({
                          ...editingTicket,
                          eventId: nextId,
                          eventType: ev?.eventType || editingTicket.eventType || 'motorsport',
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                    >
                      {events.map((evt) => (
                        <option key={evt.id} value={evt.id}>{evt.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[#64748B] font-bold mb-1">Ticket Name *</label>
                    <input
                      type="text"
                      required
                      value={editingTicket.name}
                      onChange={(e) => setEditingTicket({ ...editingTicket, name: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Category</label>
                    <select
                      value={editingTicket.category}
                      onChange={(e) => {
                        const nextCategory = e.target.value as TicketCategory;
                        const allowedDays = getRaceDayOptionsForCategory(nextCategory);
                        setEditingTicket({
                          ...editingTicket,
                          category: nextCategory,
                          raceDay: allowedDays.includes(editingTicket.raceDay) ? editingTicket.raceDay : (allowedDays[0] || editingTicket.raceDay),
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.slug}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Ticket Type / Tier</label>
                    <input
                      type="text"
                      value={editingTicket.ticketType || ''}
                      onChange={(e) => setEditingTicket({ ...editingTicket, ticketType: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Session / Day Option</label>
                    <select
                      value={editingTicket.raceDay}
                      onChange={(e) => setEditingTicket({ ...editingTicket, raceDay: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                    >
                      {Array.from(new Set([...getRaceDayOptionsForCategory(editingTicket.category), ...(editingTicket.raceDay ? [editingTicket.raceDay] : [])])).map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Section / Zone (Optional)</label>
                    <input
                      type="text"
                      placeholder="Optional section, stand, or zone"
                      value={editingTicket.section}
                      onChange={(e) => setEditingTicket({ ...editingTicket, section: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                {/* Independent Cover Image & Package Image */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="space-y-1.5">
                    <label className="block text-[#0B1F3A] font-bold">Independent Ticket Cover Image (800 × 500 px)</label>
                    <div className="flex gap-2">
                      <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold cursor-pointer shrink-0">
                        {uploadingField === 'edit_ticket_image' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          className="hidden"
                          disabled={uploadingField !== null}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            void handleCloudinaryUpload(file, 'mastrotickets/tickets', 'edit_ticket_image', (url) => {
                              setEditingTicket((prev) => (prev ? { ...prev, coverImage: url, imageUrl: url } : prev));
                            });
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="Independent Ticket Cover URL"
                        value={editingTicket.coverImage || editingTicket.imageUrl || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, coverImage: e.target.value, imageUrl: e.target.value })}
                        className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-[#0B1F3A] font-bold">Independent Package Image (800 × 500 px)</label>
                    <div className="flex gap-2">
                      <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold cursor-pointer shrink-0">
                        {uploadingField === 'edit_ticket_pkg_image' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          className="hidden"
                          disabled={uploadingField !== null}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            void handleCloudinaryUpload(file, 'mastrotickets/tickets', 'edit_ticket_pkg_image', (url) => {
                              setEditingTicket((prev) => (prev ? { ...prev, packageImage: url } : prev));
                            });
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="Independent Package Image URL"
                        value={editingTicket.packageImage || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, packageImage: e.target.value })}
                        className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 2 — DETAILS, FEATURES, BENEFITS & PRICING */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
                <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                  Section 2 — Ticket Details, Editable Features, Benefits & Pricing
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Short Description</label>
                    <input
                      type="text"
                      value={editingTicket.shortDescription || ''}
                      onChange={(e) => setEditingTicket({ ...editingTicket, shortDescription: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Access & Entry Info</label>
                    <input
                      type="text"
                      value={editingTicket.accessInfo || ''}
                      onChange={(e) => setEditingTicket({ ...editingTicket, accessInfo: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Full Description</label>
                  <textarea
                    rows={2}
                    value={editingTicket.description}
                    onChange={(e) => setEditingTicket({ ...editingTicket, description: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>

                {/* Editable Features & Benefits */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2">
                    <label className="block text-[#0B1F3A] font-bold">
                      Ticket Features ({(editingTicket.features || []).length})
                    </label>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {(editingTicket.features || []).map((feat, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={feat}
                            onChange={(e) => {
                              const next = [...(editingTicket.features || [])];
                              next[idx] = e.target.value;
                              setEditingTicket({ ...editingTicket, features: next });
                            }}
                            className="flex-1 px-2 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setEditingTicket({
                                ...editingTicket,
                                features: (editingTicket.features || []).filter((_, i) => i !== idx),
                              })
                            }
                            className="text-red-600 hover:bg-red-50 p-1 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="Add feature..."
                        value={editFeatureInput}
                        onChange={(e) => setEditFeatureInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && editFeatureInput.trim()) {
                            e.preventDefault();
                            setEditingTicket({
                              ...editingTicket,
                              features: [...(editingTicket.features || []), editFeatureInput.trim()],
                            });
                            setEditFeatureInput('');
                          }
                        }}
                        className="flex-1 px-2.5 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!editFeatureInput.trim()) return;
                          setEditingTicket({
                            ...editingTicket,
                            features: [...(editingTicket.features || []), editFeatureInput.trim()],
                          });
                          setEditFeatureInput('');
                        }}
                        className="px-2.5 py-1 bg-[#0B1F3A] text-white rounded font-bold text-xs cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>
                  </div>

                  <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2">
                    <label className="block text-[#0B1F3A] font-bold">
                      Ticket Benefits / Perks ({(editingTicket.benefits || []).length})
                    </label>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {(editingTicket.benefits || []).map((ben, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={ben}
                            onChange={(e) => {
                              const next = [...(editingTicket.benefits || [])];
                              next[idx] = e.target.value;
                              setEditingTicket({ ...editingTicket, benefits: next });
                            }}
                            className="flex-1 px-2 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setEditingTicket({
                                ...editingTicket,
                                benefits: (editingTicket.benefits || []).filter((_, i) => i !== idx),
                              })
                            }
                            className="text-red-600 hover:bg-red-50 p-1 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="Add benefit..."
                        value={editBenefitInput}
                        onChange={(e) => setEditBenefitInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && editBenefitInput.trim()) {
                            e.preventDefault();
                            setEditingTicket({
                              ...editingTicket,
                              benefits: [...(editingTicket.benefits || []), editBenefitInput.trim()],
                            });
                            setEditBenefitInput('');
                          }
                        }}
                        className="flex-1 px-2.5 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!editBenefitInput.trim()) return;
                          setEditingTicket({
                            ...editingTicket,
                            benefits: [...(editingTicket.benefits || []), editBenefitInput.trim()],
                          });
                          setEditBenefitInput('');
                        }}
                        className="px-2.5 py-1 bg-[#123B67] text-white rounded font-bold text-xs cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                </div>

                {/* Pricing & Inventory */}
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-1">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Price ($) *</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={editingTicket.price}
                      onChange={(e) => setEditingTicket({ ...editingTicket, price: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs font-mono font-bold text-[#0B1F3A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Ticket Count (Available) *</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={editingTicket.availableQuantity}
                      onChange={(e) => {
                        const nextAvail = Math.max(0, Number(e.target.value) || 0);
                        setEditingTicket({
                          ...editingTicket,
                          availableQuantity: nextAvail,
                          capacity: Math.max(nextAvail, Number(editingTicket.capacity) || nextAvail),
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#15803D] rounded-lg text-xs font-mono font-bold text-[#15803D]"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Total Capacity *</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={editingTicket.capacity}
                      onChange={(e) => setEditingTicket({ ...editingTicket, capacity: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs font-mono font-bold text-[#0B1F3A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Max Per Order</label>
                    <input
                      type="number"
                      min="1"
                      value={editingTicket.maxPerOrder}
                      onChange={(e) => setEditingTicket({ ...editingTicket, maxPerOrder: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Status & Stock Mode</label>
                    <select
                      value={editingTicket.status}
                      onChange={(e) => {
                        const nextStatus = e.target.value as 'available' | 'low_inventory' | 'sold_out';
                        setEditingTicket(applyTicketFlags(editingTicket, { statusOverride: nextStatus }));
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer font-bold text-[#0B1F3A]"
                    >
                      <option value="available">Available (In Stock)</option>
                      <option value="low_inventory">Limited Tickets Only</option>
                      <option value="sold_out">Out of Stock / Sold Out</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Storefront Order (#)</label>
                    <input
                      type="number"
                      min="1"
                      value={editingTicket.displayOrder ?? 1}
                      onChange={(e) => setEditingTicket({ ...editingTicket, displayOrder: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs font-mono font-bold"
                    />
                  </div>
                </div>

                {/* Storefront Flags & Availability Options (Full Edit Ticket) */}
                {(() => {
                  const editFlags = getTicketFlags(editingTicket);
                  return (
                    <div className="p-3 bg-white border border-[#CBD5E1] rounded-xl space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#0B1F3A] uppercase flex items-center gap-1.5">
                          <Flag className="w-3.5 h-3.5 text-[#123B67]" />
                          <span>Ticket Flags & Storefront Stock Controls</span>
                        </span>
                        <span className="text-[10px] text-[#64748B]">
                          Manual flags persist even when seat blocks are updated
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50/70 text-amber-900 font-bold text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editingTicket.status === 'low_inventory' || editFlags.limitedTicketsOnly}
                            onChange={(e) =>
                              setEditingTicket(
                                applyTicketFlags(editingTicket, {
                                  limitedTicketsOnly: e.target.checked,
                                  ...(e.target.checked ? { outOfStock: false } : {}),
                                })
                              )
                            }
                            className="rounded accent-amber-600"
                          />
                          <span>Flag: Limited Tickets Only</span>
                        </label>

                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-red-300 bg-red-50/70 text-red-900 font-bold text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editingTicket.status === 'sold_out' || editFlags.outOfStock}
                            onChange={(e) =>
                              setEditingTicket(
                                applyTicketFlags(editingTicket, {
                                  outOfStock: e.target.checked,
                                })
                              )
                            }
                            className="rounded accent-red-600"
                          />
                          <span>Flag: Out of Stock / Sold Out</span>
                        </label>

                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-orange-300 bg-orange-50/70 text-orange-900 font-bold text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editFlags.sellingFast}
                            onChange={(e) =>
                              setEditingTicket(
                                applyTicketFlags(editingTicket, {
                                  sellingFast: e.target.checked,
                                })
                              )
                            }
                            className="rounded accent-orange-600"
                          />
                          <span>Flag: Selling Fast</span>
                        </label>

                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#123B67]/30 bg-[#123B67]/5 text-[#0B1F3A] font-bold text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editFlags.bestValue}
                            onChange={(e) =>
                              setEditingTicket(
                                applyTicketFlags(editingTicket, {
                                  bestValue: e.target.checked,
                                })
                              )
                            }
                            className="rounded accent-[#123B67]"
                          />
                          <span>Flag: Best Value</span>
                        </label>

                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-700 font-bold text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editFlags.hideWhenOutOfStock}
                            onChange={(e) =>
                              setEditingTicket(
                                applyTicketFlags(editingTicket, {
                                  hideWhenOutOfStock: e.target.checked,
                                })
                              )
                            }
                            className="rounded accent-slate-700"
                          />
                          <span>Hide from Storefront when Out of Stock</span>
                        </label>
                      </div>
                    </div>
                  );
                })()}

                {/* DIRECT SEATS & SEAT BLOCKS EDITOR INSIDE EDIT TICKET MODAL */}
                <div className="p-3.5 bg-white border border-[#CBD5E1] rounded-xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2">
                    <div>
                      <span className="text-[11px] font-bold text-[#0B1F3A] uppercase tracking-wider block">
                        Seats & Seat Blocks Configuration
                      </span>
                      <span className="text-[11px] text-[#64748B]">
                        Edit seating mode, seat blocks, and individual seat numbers directly below. Changes save when you click "Save All Ticket Changes".
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 bg-[#F5F7FA] p-1 rounded-lg border border-[#E2E8F0]">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingTicket({ ...editingTicket, isAssignedSeating: true })
                        }
                        className={`px-2.5 py-1 rounded text-[11px] font-bold uppercase cursor-pointer ${
                          editingTicket.isAssignedSeating
                            ? 'bg-[#0B1F3A] text-white'
                            : 'text-[#64748B] hover:text-[#0B1F3A]'
                        }`}
                      >
                        Reserved Seats
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingTicket({ ...editingTicket, isAssignedSeating: false })
                        }
                        className={`px-2.5 py-1 rounded text-[11px] font-bold uppercase cursor-pointer ${
                          !editingTicket.isAssignedSeating
                            ? 'bg-[#123B67] text-white'
                            : 'text-[#64748B] hover:text-[#0B1F3A]'
                        }`}
                      >
                        General Admission
                      </button>
                    </div>
                  </div>

                  {editingTicket.isAssignedSeating ? (
                    <div className="space-y-3">
                      {/* Quick Pattern Generator & Add Block Row */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-[#F8FAFC] p-2.5 rounded-lg border border-[#E2E8F0]">
                        <div className="sm:col-span-4">
                          <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                            Group Pattern (e.g. 2 + 2 + 4 + 2)
                          </label>
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={editTicketPatternInput}
                              onChange={(e) => setEditTicketPatternInput(e.target.value)}
                              placeholder="2 + 2 + 4 + 2"
                              className="flex-1 px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded text-xs font-mono font-bold text-[#0B1F3A]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const gs =
                                  editingTicket.motorsportDetails?.grandstand ||
                                  editingTicket.sportsDetails?.stand ||
                                  editingTicket.section ||
                                  editingTicket.name;
                                const sec =
                                  editingTicket.motorsportDetails?.seatingSection ||
                                  editingTicket.concertDetails?.seatingSection ||
                                  editingTicket.sportsDetails?.section ||
                                  editingTicket.section ||
                                  'Main Section';
                                const generated = buildSeatBlocksFromPattern({
                                  ticketId: editingTicket.id,
                                  pattern: editTicketPatternInput,
                                  grandstand: gs,
                                  section: sec,
                                  row: 'Row A',
                                  startSeatNumber: 1,
                                  gapBetweenBlocks: 2,
                                });
                                if (generated.length === 0) return;
                                const protectedBlocks = (editingTicket.seatBlocks || []).filter((b) =>
                                  b.seats.some((s) => s.status === 'sold' || s.status === 'held')
                                );
                                const nextBlocks = [...protectedBlocks, ...generated].map((b, i) => ({
                                  ...b,
                                  displayOrder: i + 1,
                                }));
                                const synced = syncTicketCountsFromSeatBlocks({
                                  ...editingTicket,
                                  isAssignedSeating: true,
                                  seatBlocks: nextBlocks,
                                });
                                setEditingTicket(synced);
                              }}
                              className="px-2.5 py-1.5 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded text-[11px] font-bold cursor-pointer shrink-0"
                            >
                              Apply Pattern
                            </button>
                          </div>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                            New Block Name
                          </label>
                          <input
                            type="text"
                            value={editTicketNewBlockName}
                            onChange={(e) => setEditTicketNewBlockName(e.target.value)}
                            placeholder={indexToBlockLabel((editingTicket.seatBlocks || []).length)}
                            className="w-full px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded text-xs"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                            Row
                          </label>
                          <input
                            type="text"
                            value={editTicketNewBlockRow}
                            onChange={(e) => setEditTicketNewBlockRow(e.target.value)}
                            placeholder="Row A"
                            className="w-full px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded text-xs"
                          />
                        </div>

                        <div className="sm:col-span-4">
                          <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                            Add Block Seats (e.g. 1, 2 or 10-13)
                          </label>
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={editTicketNewBlockSeats}
                              onChange={(e) => setEditTicketNewBlockSeats(e.target.value)}
                              placeholder="1, 2, 3, 4"
                              className="flex-1 px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded text-xs font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const seatNumbers = parseSeatNumbersInput(editTicketNewBlockSeats);
                                if (seatNumbers.length === 0) return;
                                const existing = editingTicket.seatBlocks || [];
                                const gs =
                                  editingTicket.motorsportDetails?.grandstand ||
                                  editingTicket.sportsDetails?.stand ||
                                  editingTicket.section ||
                                  editingTicket.name;
                                const sec =
                                  editingTicket.motorsportDetails?.seatingSection ||
                                  editingTicket.concertDetails?.seatingSection ||
                                  editingTicket.sportsDetails?.section ||
                                  editingTicket.section ||
                                  'Main Section';
                                const blockName =
                                  editTicketNewBlockName.trim() || indexToBlockLabel(existing.length);
                                const created = createSeatBlockFromSeatNumbers({
                                  ticketId: editingTicket.id,
                                  blockName,
                                  grandstand: gs,
                                  section: sec,
                                  row: editTicketNewBlockRow.trim() || 'Row A',
                                  displayOrder: existing.length + 1,
                                  seatNumbers,
                                });
                                const synced = syncTicketCountsFromSeatBlocks({
                                  ...editingTicket,
                                  isAssignedSeating: true,
                                  seatBlocks: [...existing, created],
                                });
                                setEditingTicket(synced);
                                setEditTicketNewBlockName('');
                              }}
                              className="px-2.5 py-1.5 bg-[#123B67] hover:bg-[#1D5288] text-white rounded text-[11px] font-bold cursor-pointer shrink-0"
                            >
                              + Add Block
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Editable List of Current Seat Blocks & Their Seat Numbers */}
                      {Array.isArray(editingTicket.seatBlocks) && editingTicket.seatBlocks.length > 0 ? (
                        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                          {editingTicket.seatBlocks.map((blk, bIdx) => {
                            const lockedSeats = blk.seats.filter(
                              (s) => s.status === 'sold' || s.status === 'held'
                            );
                            const unlockedSeatStr = blk.seats
                              .filter((s) => s.status !== 'sold' && s.status !== 'held')
                              .map((s) => s.seatNumber)
                              .join(', ');

                            return (
                              <div
                                key={blk.id}
                                className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex flex-wrap items-center gap-2 text-xs"
                              >
                                <input
                                  type="text"
                                  value={blk.name}
                                  onChange={(e) => {
                                    const nextName = e.target.value;
                                    const nextBlocks = (editingTicket.seatBlocks || []).map((b, i) =>
                                      i === bIdx
                                        ? {
                                            ...b,
                                            name: nextName,
                                            seats: b.seats.map((s) => ({ ...s, blockName: nextName })),
                                          }
                                        : b
                                    );
                                    setEditingTicket({ ...editingTicket, seatBlocks: nextBlocks });
                                  }}
                                  placeholder="Block Name"
                                  className="w-24 px-2 py-1 bg-white border border-[#CBD5E1] rounded font-bold text-[#0B1F3A]"
                                />
                                <input
                                  type="text"
                                  value={blk.row || ''}
                                  onChange={(e) => {
                                    const nextRow = e.target.value;
                                    const nextBlocks = (editingTicket.seatBlocks || []).map((b, i) =>
                                      i === bIdx
                                        ? {
                                            ...b,
                                            row: nextRow,
                                            seats: b.seats.map((s) => ({ ...s, row: nextRow })),
                                          }
                                        : b
                                    );
                                    setEditingTicket({ ...editingTicket, seatBlocks: nextBlocks });
                                  }}
                                  placeholder="Row"
                                  className="w-20 px-2 py-1 bg-white border border-[#CBD5E1] rounded text-[#0B1F3A]"
                                />
                                <div className="flex-1 min-w-[180px] flex items-center gap-1.5">
                                  <span className="text-[10px] font-bold text-[#64748B] uppercase shrink-0">
                                    Seats:
                                  </span>
                                  <input
                                    type="text"
                                    defaultValue={unlockedSeatStr}
                                    key={`${blk.id}-${blk.seats.length}`}
                                    onBlur={(e) => {
                                      const parsed = parseSeatNumbersInput(e.target.value);
                                      const lockedNums = new Set(
                                        lockedSeats.map((s) => s.seatNumber.toLowerCase())
                                      );
                                      const cleanNums = parsed.filter(
                                        (n) => !lockedNums.has(n.toLowerCase())
                                      );
                                      const rebuiltUnlocked = cleanNums.map((seatNum, idx) => {
                                        const parsedNum = /^\d+$/.test(seatNum)
                                          ? parseInt(seatNum, 10)
                                          : undefined;
                                        return {
                                          id: `${blk.id}-s-${idx}-${seatNum.replace(/[^a-zA-Z0-9_-]/g, '')}`,
                                          blockId: blk.id,
                                          blockName: blk.name,
                                          grandstand: blk.grandstand,
                                          section: blk.section,
                                          row: blk.row,
                                          seatNumber: seatNum,
                                          numericSeat: parsedNum,
                                          sequenceIndex: lockedSeats.length + idx,
                                          status: 'available' as const,
                                        };
                                      });
                                      const nextBlocks = (editingTicket.seatBlocks || [])
                                        .map((b, i) =>
                                          i === bIdx
                                            ? {
                                                ...b,
                                                seats: [...lockedSeats, ...rebuiltUnlocked].map(
                                                  (s, sIdx) => ({
                                                    ...s,
                                                    sequenceIndex: sIdx,
                                                  })
                                                ),
                                              }
                                            : b
                                        )
                                        .filter((b) => b.seats.length > 0);
                                      const synced = syncTicketCountsFromSeatBlocks({
                                        ...editingTicket,
                                        seatBlocks: nextBlocks,
                                      });
                                      setEditingTicket(synced);
                                    }}
                                    placeholder="e.g. 1, 2, 3, 4"
                                    className="w-full px-2.5 py-1 bg-white border border-[#123B67] rounded font-mono font-bold text-[#0B1F3A]"
                                  />
                                </div>
                                <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[#15803D] font-mono text-[10px] font-bold">
                                  {blk.seats.filter((s) => s.status === 'available').length} avail
                                </span>
                                {lockedSeats.length > 0 && (
                                  <span className="px-2 py-0.5 rounded bg-blue-50 text-[#123B67] font-mono text-[10px] font-bold">
                                    {lockedSeats.length} sold/held
                                  </span>
                                )}
                                <button
                                  type="button"
                                  disabled={lockedSeats.length > 0}
                                  onClick={() => {
                                    const nextBlocks = (editingTicket.seatBlocks || []).filter(
                                      (_, i) => i !== bIdx
                                    );
                                    const synced = syncTicketCountsFromSeatBlocks({
                                      ...editingTicket,
                                      seatBlocks: nextBlocks,
                                    });
                                    setEditingTicket(synced);
                                  }}
                                  title={
                                    lockedSeats.length > 0
                                      ? 'Cannot delete block with sold/held seats'
                                      : 'Remove block'
                                  }
                                  className="p-1 text-red-600 hover:bg-red-50 rounded disabled:opacity-35 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-[11px] text-[#64748B] bg-[#F8FAFC] p-2.5 rounded-lg border border-dashed border-[#CBD5E1]">
                          No specific seat blocks configured yet — using Available Qty ({editingTicket.availableQuantity}) & Total Capacity ({editingTicket.capacity}). You can apply a group pattern above or add seat blocks anytime.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#64748B] bg-[#F8FAFC] p-2.5 rounded-lg border border-[#E2E8F0]">
                      General Admission mode active — inventory is controlled directly by <strong>Ticket Count (Available)</strong> ({editingTicket.availableQuantity}) and <strong>Total Capacity</strong> ({editingTicket.capacity}) above.
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3 bg-white border border-[#E2E8F0] rounded-lg items-center">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="editVatIncluded"
                      checked={editingTicket.vatIncluded ?? true}
                      onChange={(e) => setEditingTicket({ ...editingTicket, vatIncluded: e.target.checked })}
                      className="w-4 h-4 rounded accent-[#123B67] cursor-pointer"
                    />
                    <label htmlFor="editVatIncluded" className="font-bold text-[#0B1F3A] cursor-pointer">
                      VAT Included
                    </label>
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">VAT Rate (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={editingTicket.vatRate ?? 5}
                      onChange={(e) => setEditingTicket({ ...editingTicket, vatRate: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Sale Start Date</label>
                    <input
                      type="date"
                      value={editingTicket.saleStartDate || ''}
                      onChange={(e) => setEditingTicket({ ...editingTicket, saleStartDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Sale End Date</label>
                    <input
                      type="date"
                      value={editingTicket.saleEndDate || ''}
                      onChange={(e) => setEditingTicket({ ...editingTicket, saleEndDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 3 — PACKAGE & CATEGORY-SPECIFIC FIELDS */}
              <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5">
                  <div className="font-sports font-black text-xs text-[#0B1F3A] uppercase tracking-wider">
                    Section 3 — Package Configuration & Category-Specific Fields
                  </div>
                  <select
                    value={editingTicket.eventType || 'motorsport'}
                    onChange={(e) => setEditingTicket({ ...editingTicket, eventType: e.target.value as EventTypeKind })}
                    className="px-2.5 py-1 bg-white border border-[#123B67] rounded-lg text-xs font-bold text-[#123B67] cursor-pointer"
                  >
                    {(Object.keys(EVENT_TYPE_LABELS) as EventTypeKind[]).map((k) => (
                      <option key={k} value={k}>Schema: {EVENT_TYPE_LABELS[k]}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Link Ticket Package</label>
                    <select
                      value={editingTicket.packageId || ''}
                      onChange={(e) => {
                        const pkgId = e.target.value;
                        const pkg = ticketPackages.find((p) => p.id === pkgId);
                        setEditingTicket({
                          ...editingTicket,
                          packageId: pkgId,
                          packageName: pkg?.name || editingTicket.packageName,
                          packageDescription: pkg?.description || editingTicket.packageDescription,
                          packageImage: pkg?.imageUrl || editingTicket.packageImage,
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                    >
                      <option value="">— Custom / Standalone Ticket —</option>
                      {ticketPackages.map((pkg) => (
                        <option key={pkg.id} value={pkg.id}>{pkg.name} ({pkg.tier})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Package Title</label>
                    <input
                      type="text"
                      value={editingTicket.packageName || ''}
                      onChange={(e) => setEditingTicket({ ...editingTicket, packageName: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[#64748B] font-bold mb-1">Package Summary</label>
                    <input
                      type="text"
                      value={editingTicket.packageDescription || ''}
                      onChange={(e) => setEditingTicket({ ...editingTicket, packageDescription: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                    />
                  </div>
                </div>

                {/* A. MOTORSPORT */}
                {(editingTicket.eventType || 'motorsport') === 'motorsport' && (
                  <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2">
                    <div className="text-[11px] font-bold text-[#123B67] uppercase">Formula 1 & Motorsport Attributes</div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <input
                        type="text"
                        placeholder="Race Weekend Day"
                        value={editingTicket.motorsportDetails?.raceWeekendDay || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, motorsportDetails: { ...(editingTicket.motorsportDetails || {}), raceWeekendDay: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <select
                        value={editingTicket.motorsportDetails?.sessionType || 'Full Weekend'}
                        onChange={(e) => setEditingTicket({ ...editingTicket, motorsportDetails: { ...(editingTicket.motorsportDetails || {}), sessionType: e.target.value as any } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs cursor-pointer"
                      >
                        <option value="Full Weekend">Full Weekend</option>
                        <option value="Practice">Practice</option>
                        <option value="Qualifying">Qualifying</option>
                        <option value="Sprint">Sprint</option>
                        <option value="Main Race">Main Race</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Grandstand"
                        value={editingTicket.motorsportDetails?.grandstand || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, motorsportDetails: { ...(editingTicket.motorsportDetails || {}), grandstand: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Seating Section"
                        value={editingTicket.motorsportDetails?.seatingSection || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, motorsportDetails: { ...(editingTicket.motorsportDetails || {}), seatingSection: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Seat Info"
                        value={editingTicket.motorsportDetails?.seatInfo || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, motorsportDetails: { ...(editingTicket.motorsportDetails || {}), seatInfo: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Hospitality Access"
                        value={editingTicket.motorsportDetails?.hospitalityAccess || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, motorsportDetails: { ...(editingTicket.motorsportDetails || {}), hospitalityAccess: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Paddock Access"
                        value={editingTicket.motorsportDetails?.paddockAccess || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, motorsportDetails: { ...(editingTicket.motorsportDetails || {}), paddockAccess: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Package Inclusions"
                        value={editingTicket.motorsportDetails?.packageInclusions || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, motorsportDetails: { ...(editingTicket.motorsportDetails || {}), packageInclusions: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* B. CONCERT */}
                {editingTicket.eventType === 'concert' && (
                  <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2">
                    <div className="text-[11px] font-bold text-[#123B67] uppercase">Concert Attributes</div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <input
                        type="text"
                        placeholder="Artist / Performer"
                        value={editingTicket.concertDetails?.artistInfo || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, concertDetails: { ...(editingTicket.concertDetails || {}), artistInfo: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="date"
                        value={editingTicket.concertDetails?.performanceDate || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, concertDetails: { ...(editingTicket.concertDetails || {}), performanceDate: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Performance Time"
                        value={editingTicket.concertDetails?.performanceTime || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, concertDetails: { ...(editingTicket.concertDetails || {}), performanceTime: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <select
                        value={editingTicket.concertDetails?.seatingMode || 'standing'}
                        onChange={(e) => setEditingTicket({ ...editingTicket, concertDetails: { ...(editingTicket.concertDetails || {}), seatingMode: e.target.value as any } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs cursor-pointer"
                      >
                        <option value="standing">Standing</option>
                        <option value="seated">Seated</option>
                        <option value="mixed">Mixed</option>
                      </select>
                      <select
                        value={editingTicket.concertDetails?.accessTier || 'general_admission'}
                        onChange={(e) => setEditingTicket({ ...editingTicket, concertDetails: { ...(editingTicket.concertDetails || {}), accessTier: e.target.value as any } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs cursor-pointer"
                      >
                        <option value="general_admission">General Admission</option>
                        <option value="front_row">Front Row / Golden Circle</option>
                        <option value="vip_access">VIP Access</option>
                        <option value="hospitality">Hospitality</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Seating Section"
                        value={editingTicket.concertDetails?.seatingSection || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, concertDetails: { ...(editingTicket.concertDetails || {}), seatingSection: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Age Restrictions"
                        value={editingTicket.concertDetails?.ageRestrictions || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, concertDetails: { ...(editingTicket.concertDetails || {}), ageRestrictions: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Package Inclusions"
                        value={editingTicket.concertDetails?.packageInclusions || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, concertDetails: { ...(editingTicket.concertDetails || {}), packageInclusions: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* C. FESTIVAL */}
                {editingTicket.eventType === 'festival' && (
                  <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2">
                    <div className="text-[11px] font-bold text-[#123B67] uppercase">Festival Attributes</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        placeholder="Festival Day"
                        value={editingTicket.festivalDetails?.festivalDay || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, festivalDetails: { ...(editingTicket.festivalDetails || {}), festivalDay: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <select
                        value={editingTicket.festivalDetails?.passDuration || 'multi_day'}
                        onChange={(e) => setEditingTicket({ ...editingTicket, festivalDetails: { ...(editingTicket.festivalDetails || {}), passDuration: e.target.value as any } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs cursor-pointer"
                      >
                        <option value="single_day">Single-Day Pass</option>
                        <option value="multi_day">Multi-Day Pass</option>
                      </select>
                      <select
                        value={editingTicket.festivalDetails?.passTier || 'general_admission'}
                        onChange={(e) => setEditingTicket({ ...editingTicket, festivalDetails: { ...(editingTicket.festivalDetails || {}), passTier: e.target.value as any } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs cursor-pointer"
                      >
                        <option value="general_admission">General Admission</option>
                        <option value="weekend_pass">Weekend Pass</option>
                        <option value="vip_pass">VIP Pass</option>
                        <option value="hospitality">Hospitality</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Camping Access"
                        value={editingTicket.festivalDetails?.campingAccess || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, festivalDetails: { ...(editingTicket.festivalDetails || {}), campingAccess: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Fast-Track Entry"
                        value={editingTicket.festivalDetails?.fastTrackEntry || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, festivalDetails: { ...(editingTicket.festivalDetails || {}), fastTrackEntry: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Package Inclusions"
                        value={editingTicket.festivalDetails?.packageInclusions || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, festivalDetails: { ...(editingTicket.festivalDetails || {}), packageInclusions: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* D. SPORTS */}
                {editingTicket.eventType === 'sports' && (
                  <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2">
                    <div className="text-[11px] font-bold text-[#123B67] uppercase">Sports Event Attributes</div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <input
                        type="text"
                        placeholder="Home Team"
                        value={editingTicket.sportsDetails?.homeTeam || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, sportsDetails: { ...(editingTicket.sportsDetails || {}), homeTeam: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Away Team"
                        value={editingTicket.sportsDetails?.awayTeam || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, sportsDetails: { ...(editingTicket.sportsDetails || {}), awayTeam: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Competition"
                        value={editingTicket.sportsDetails?.competition || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, sportsDetails: { ...(editingTicket.sportsDetails || {}), competition: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="date"
                        value={editingTicket.sportsDetails?.matchDate || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, sportsDetails: { ...(editingTicket.sportsDetails || {}), matchDate: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Match Time"
                        value={editingTicket.sportsDetails?.matchTime || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, sportsDetails: { ...(editingTicket.sportsDetails || {}), matchTime: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Stand / Tribune"
                        value={editingTicket.sportsDetails?.stand || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, sportsDetails: { ...(editingTicket.sportsDetails || {}), stand: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Section / Block / Row"
                        value={editingTicket.sportsDetails?.section || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, sportsDetails: { ...(editingTicket.sportsDetails || {}), section: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Hospitality Package"
                        value={editingTicket.sportsDetails?.hospitalityPackage || ''}
                        onChange={(e) => setEditingTicket({ ...editingTicket, sportsDetails: { ...(editingTicket.sportsDetails || {}), hospitalityPackage: e.target.value } })}
                        className="px-2.5 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* E. CUSTOM ATTRIBUTES */}
                <div className="p-3 bg-white border border-[#E2E8F0] rounded-lg space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#0B1F3A] uppercase">
                      Custom Ticket Attributes (
                      {(editingTicket.customAttributes || []).filter((a) => !isInternalFlagAttribute(a)).length}
                      )
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTicket({
                          ...editingTicket,
                          customAttributes: [...(editingTicket.customAttributes || []), { label: '', value: '' }],
                        })
                      }
                      className="px-2.5 py-1 bg-[#0B1F3A] text-white rounded font-bold text-[10px] cursor-pointer"
                    >
                      + Add Custom Field
                    </button>
                  </div>
                  {(editingTicket.customAttributes || []).map((attr, idx) => {
                    if (isInternalFlagAttribute(attr)) return null;
                    return (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="Field Label"
                          value={attr.label}
                          onChange={(e) => {
                            const next = [...(editingTicket.customAttributes || [])];
                            next[idx] = { ...next[idx], label: e.target.value };
                            setEditingTicket({ ...editingTicket, customAttributes: next });
                          }}
                          className="w-1/3 px-2.5 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs font-bold"
                        />
                        <input
                          type="text"
                          placeholder="Field Value"
                          value={attr.value}
                          onChange={(e) => {
                            const next = [...(editingTicket.customAttributes || [])];
                            next[idx] = { ...next[idx], value: e.target.value };
                            setEditingTicket({ ...editingTicket, customAttributes: next });
                          }}
                          className="flex-1 px-2.5 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setEditingTicket({
                              ...editingTicket,
                              customAttributes: (editingTicket.customAttributes || []).filter((_, i) => i !== idx),
                            })
                          }
                          className="text-red-600 p-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setEditingTicket(null)}
                  className="px-4 py-2 border border-[#E2E8F0] rounded-lg font-bold text-[#64748B] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingTicketModal}
                  className="px-6 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {isSavingTicketModal ? 'Saving Changes...' : 'Save All Ticket Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================
          MODAL: ADD CATEGORY
         ==================================================== */}
      {isAddingCategory && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-lg w-full p-6 text-xs text-[#111827] shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase">
                Add Event & Ticket Category
              </h3>
              <button onClick={() => setIsAddingCategory(false)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCategory} className="space-y-3">
              <div>
                <label className="block text-[#64748B] font-bold mb-1">Category Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Live Concerts, VIP Hospitality, Grandstand"
                  value={categoryForm.name}
                  onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Slug Identifier</label>
                  <input
                    type="text"
                    placeholder="e.g. concert"
                    value={categoryForm.slug}
                    onChange={(e) => setCategoryForm({ ...categoryForm, slug: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Event Type Schema</label>
                  <select
                    value={categoryForm.eventType}
                    onChange={(e) => setCategoryForm({ ...categoryForm, eventType: e.target.value as EventTypeKind })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                  >
                    {(Object.keys(EVENT_TYPE_LABELS) as EventTypeKind[]).map((k) => (
                      <option key={k} value={k}>{EVENT_TYPE_LABELS[k]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Badge Theme Color</label>
                  <input
                    type="text"
                    value={categoryForm.badgeColor}
                    onChange={(e) => setCategoryForm({ ...categoryForm, badgeColor: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#64748B] font-bold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={categoryForm.description}
                  onChange={(e) => setCategoryForm({ ...categoryForm, description: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="cat-home-visible"
                  checked={categoryForm.visibleOnHomepage}
                  onChange={(e) => setCategoryForm({ ...categoryForm, visibleOnHomepage: e.target.checked })}
                  className="rounded accent-[#123B67]"
                />
                <label htmlFor="cat-home-visible" className="font-bold text-[#0B1F3A] cursor-pointer">
                  Visible in Homepage Category Filter
                </label>
              </div>

              {/* Editable Session / Day Options */}
              <div className="p-3.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-[#0B1F3A] font-bold">
                      Session / Day Options ({categoryForm.raceDayOptions.length})
                    </label>
                    <p className="text-[11px] text-[#64748B]">
                      Configure available session or pass duration options for this category.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCategoryForm({ ...categoryForm, raceDayOptions: [...raceDayOptions] })}
                    className="text-[10px] font-bold text-[#123B67] hover:underline cursor-pointer"
                  >
                    Reset List
                  </button>
                </div>

                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {categoryForm.raceDayOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) => {
                          const updated = [...categoryForm.raceDayOptions];
                          updated[idx] = e.target.value;
                          setCategoryForm({ ...categoryForm, raceDayOptions: updated });
                        }}
                        className="flex-1 px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-medium text-[#0B1F3A]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (categoryForm.raceDayOptions.length <= 1) return;
                          setCategoryForm({
                            ...categoryForm,
                            raceDayOptions: categoryForm.raceDayOptions.filter((_, i) => i !== idx),
                          });
                        }}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Add option (e.g. Single-Day Pass, Full Weekend, Evening Show)"
                    value={newCategoryRaceDayInput}
                    onChange={(e) => setNewCategoryRaceDayInput(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = newCategoryRaceDayInput.trim();
                      if (!val) return;
                      if (!categoryForm.raceDayOptions.includes(val)) {
                        setCategoryForm({
                          ...categoryForm,
                          raceDayOptions: [...categoryForm.raceDayOptions, val],
                        });
                      }
                      setNewCategoryRaceDayInput('');
                    }}
                    className="px-3 py-1.5 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setIsAddingCategory(false)}
                  className="px-4 py-2 border border-[#E2E8F0] rounded-lg font-bold text-[#64748B] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer"
                >
                  Save Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================
          MODAL: EDIT CATEGORY
         ==================================================== */}
      {editingCategory && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-lg w-full p-6 text-xs text-[#111827] shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase">
                Edit Category: {editingCategory.name}
              </h3>
              <button onClick={() => setEditingCategory(null)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-3">
              <div>
                <label className="block text-[#64748B] font-bold mb-1">Category Name *</label>
                <input
                  type="text"
                  required
                  value={editingCategory.name}
                  onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Event Type Schema</label>
                  <select
                    value={editingCategory.eventType || 'motorsport'}
                    onChange={(e) => setEditingCategory({ ...editingCategory, eventType: e.target.value as EventTypeKind })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                  >
                    {(Object.keys(EVENT_TYPE_LABELS) as EventTypeKind[]).map((k) => (
                      <option key={k} value={k}>{EVENT_TYPE_LABELS[k]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Badge Color Hex</label>
                  <input
                    type="text"
                    value={editingCategory.badgeColor || '#0B1F3A'}
                    onChange={(e) => setEditingCategory({ ...editingCategory, badgeColor: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#64748B] font-bold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editingCategory.description}
                  onChange={(e) => setEditingCategory({ ...editingCategory, description: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="edit-cat-home-visible"
                  checked={editingCategory.visibleOnHomepage ?? true}
                  onChange={(e) => setEditingCategory({ ...editingCategory, visibleOnHomepage: e.target.checked })}
                  className="rounded accent-[#123B67]"
                />
                <label htmlFor="edit-cat-home-visible" className="font-bold text-[#0B1F3A] cursor-pointer">
                  Visible in Homepage Category Filter
                </label>
              </div>

              {/* Editable Session / Day Options */}
              <div className="p-3.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-[#0B1F3A] font-bold">
                      Session / Day Options ({(editingCategory.raceDayOptions || raceDayOptions).length})
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingCategory({ ...editingCategory, raceDayOptions: [...DEFAULT_RACE_DAY_OPTIONS] })}
                    className="text-[10px] font-bold text-[#123B67] hover:underline cursor-pointer"
                  >
                    Reset Defaults
                  </button>
                </div>

                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {(editingCategory.raceDayOptions || raceDayOptions).map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) => {
                          const currentList = [...(editingCategory.raceDayOptions || raceDayOptions)];
                          currentList[idx] = e.target.value;
                          setEditingCategory({ ...editingCategory, raceDayOptions: currentList });
                        }}
                        className="flex-1 px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-medium text-[#0B1F3A]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const currentList = [...(editingCategory.raceDayOptions || raceDayOptions)];
                          if (currentList.length <= 1) return;
                          setEditingCategory({
                            ...editingCategory,
                            raceDayOptions: currentList.filter((_, i) => i !== idx),
                          });
                        }}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Add option..."
                    value={editCategoryRaceDayInput}
                    onChange={(e) => setEditCategoryRaceDayInput(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = editCategoryRaceDayInput.trim();
                      if (!val) return;
                      const currentList = [...(editingCategory.raceDayOptions || raceDayOptions)];
                      if (!currentList.includes(val)) {
                        setEditingCategory({
                          ...editingCategory,
                          raceDayOptions: [...currentList, val],
                        });
                      }
                      setEditCategoryRaceDayInput('');
                    }}
                    className="px-3 py-1.5 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setEditingCategory(null)}
                  className="px-4 py-2 border border-[#E2E8F0] rounded-lg font-bold text-[#64748B] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer"
                >
                  Save Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================
          MODAL: ADD / EDIT HOMEPAGE HERO BANNER
         ==================================================== */}
      {(isAddingHeroBanner || editingHeroBanner) && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-2xl w-full p-6 text-xs text-[#111827] shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <div>
                <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase">
                  {editingHeroBanner ? `Edit Hero Banner: ${editingHeroBanner.title}` : 'Create Homepage Hero Banner'}
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  Independent homepage hero carousel slide — completely separate from event and ticket images
                </p>
              </div>
              <button
                onClick={() => {
                  setIsAddingHeroBanner(false);
                  setEditingHeroBanner(null);
                }}
                className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={editingHeroBanner ? handleSaveHeroBanner : handleCreateHeroBanner}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Hero Headline Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="Headline displayed on hero banner"
                    value={editingHeroBanner ? editingHeroBanner.title : heroBannerForm.title}
                    onChange={(e) =>
                      editingHeroBanner
                        ? setEditingHeroBanner({ ...editingHeroBanner, title: e.target.value })
                        : setHeroBannerForm({ ...heroBannerForm, title: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Hero Subtitle / Badge</label>
                  <input
                    type="text"
                    placeholder="e.g. Official Global Marketplace"
                    value={editingHeroBanner ? editingHeroBanner.subtitle : heroBannerForm.subtitle}
                    onChange={(e) =>
                      editingHeroBanner
                        ? setEditingHeroBanner({ ...editingHeroBanner, subtitle: e.target.value })
                        : setHeroBannerForm({ ...heroBannerForm, subtitle: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#64748B] font-bold mb-1">Promotional Description Text</label>
                <textarea
                  rows={2}
                  placeholder="Supporting promotional copy on the hero slide..."
                  value={editingHeroBanner ? editingHeroBanner.promotionalText : heroBannerForm.promotionalText}
                  onChange={(e) =>
                    editingHeroBanner
                      ? setEditingHeroBanner({ ...editingHeroBanner, promotionalText: e.target.value })
                      : setHeroBannerForm({ ...heroBannerForm, promotionalText: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">CTA Button Label</label>
                  <input
                    type="text"
                    placeholder="Explore Tickets"
                    value={editingHeroBanner ? editingHeroBanner.ctaLabel : heroBannerForm.ctaLabel}
                    onChange={(e) =>
                      editingHeroBanner
                        ? setEditingHeroBanner({ ...editingHeroBanner, ctaLabel: e.target.value })
                        : setHeroBannerForm({ ...heroBannerForm, ctaLabel: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">CTA Destination URL / Path</label>
                  <input
                    type="text"
                    placeholder="/events or /events/your-slug"
                    value={editingHeroBanner ? editingHeroBanner.ctaDestination : heroBannerForm.ctaDestination}
                    onChange={(e) =>
                      editingHeroBanner
                        ? setEditingHeroBanner({ ...editingHeroBanner, ctaDestination: e.target.value })
                        : setHeroBannerForm({ ...heroBannerForm, ctaDestination: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Link Associated Event (Optional)</label>
                  <select
                    value={(editingHeroBanner ? editingHeroBanner.associatedEventId : heroBannerForm.associatedEventId) || ''}
                    onChange={(e) =>
                      editingHeroBanner
                        ? setEditingHeroBanner({ ...editingHeroBanner, associatedEventId: e.target.value })
                        : setHeroBannerForm({ ...heroBannerForm, associatedEventId: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                  >
                    <option value="">— No Linked Event —</option>
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.id}>{ev.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Independent Desktop Hero Image */}
              <div className="space-y-1.5">
                <label className="block text-[#0B1F3A] font-bold">
                  Desktop Hero Banner Image * (Recommended: 1920 × 820 px · 16:9 Widescreen)
                </label>
                <div className="flex gap-2">
                  <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold cursor-pointer shrink-0">
                    {uploadingField === 'hero_desktop' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>Upload Desktop Banner</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        void handleCloudinaryUpload(file, 'mastrotickets/hero_banners', 'hero_desktop', (url) => {
                          if (editingHeroBanner) {
                            setEditingHeroBanner((prev) => (prev ? { ...prev, desktopImage: url } : prev));
                          } else {
                            setHeroBannerForm((prev) => ({ ...prev, desktopImage: url }));
                          }
                        });
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="https://res.cloudinary.com/... (Independent Desktop Hero Image)"
                    value={editingHeroBanner ? editingHeroBanner.desktopImage : heroBannerForm.desktopImage}
                    onChange={(e) =>
                      editingHeroBanner
                        ? setEditingHeroBanner({ ...editingHeroBanner, desktopImage: e.target.value })
                        : setHeroBannerForm({ ...heroBannerForm, desktopImage: e.target.value })
                    }
                    className="flex-1 px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              {/* Independent Mobile Hero Image */}
              <div className="space-y-1.5">
                <label className="block text-[#0B1F3A] font-bold">
                  Mobile Hero Banner Image (Optional · Recommended: 1080 × 1350 px Portrait)
                </label>
                <div className="flex gap-2">
                  <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold cursor-pointer shrink-0">
                    {uploadingField === 'hero_mobile' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>Upload Mobile Banner</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        void handleCloudinaryUpload(file, 'mastrotickets/hero_banners', 'hero_mobile', (url) => {
                          if (editingHeroBanner) {
                            setEditingHeroBanner((prev) => (prev ? { ...prev, mobileImage: url } : prev));
                          } else {
                            setHeroBannerForm((prev) => ({ ...prev, mobileImage: url }));
                          }
                        });
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    placeholder="https://res.cloudinary.com/... (Optional Mobile Hero Image)"
                    value={(editingHeroBanner ? editingHeroBanner.mobileImage : heroBannerForm.mobileImage) || ''}
                    onChange={(e) =>
                      editingHeroBanner
                        ? setEditingHeroBanner({ ...editingHeroBanner, mobileImage: e.target.value })
                        : setHeroBannerForm({ ...heroBannerForm, mobileImage: e.target.value })
                    }
                    className="flex-1 px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Display Order</label>
                  <input
                    type="number"
                    value={editingHeroBanner ? editingHeroBanner.displayOrder : heroBannerForm.displayOrder}
                    onChange={(e) =>
                      editingHeroBanner
                        ? setEditingHeroBanner({ ...editingHeroBanner, displayOrder: Number(e.target.value) })
                        : setHeroBannerForm({ ...heroBannerForm, displayOrder: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Start Date (Optional)</label>
                  <input
                    type="date"
                    value={(editingHeroBanner ? editingHeroBanner.startDate : heroBannerForm.startDate) || ''}
                    onChange={(e) =>
                      editingHeroBanner
                        ? setEditingHeroBanner({ ...editingHeroBanner, startDate: e.target.value })
                        : setHeroBannerForm({ ...heroBannerForm, startDate: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">End Date (Optional)</label>
                  <input
                    type="date"
                    value={(editingHeroBanner ? editingHeroBanner.endDate : heroBannerForm.endDate) || ''}
                    onChange={(e) =>
                      editingHeroBanner
                        ? setEditingHeroBanner({ ...editingHeroBanner, endDate: e.target.value })
                        : setHeroBannerForm({ ...heroBannerForm, endDate: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div className="flex items-center gap-2 pt-4">
                  <input
                    type="checkbox"
                    id="hero-enabled-toggle"
                    checked={editingHeroBanner ? editingHeroBanner.enabled : heroBannerForm.enabled}
                    onChange={(e) =>
                      editingHeroBanner
                        ? setEditingHeroBanner({ ...editingHeroBanner, enabled: e.target.checked })
                        : setHeroBannerForm({ ...heroBannerForm, enabled: e.target.checked })
                    }
                    className="w-4 h-4 rounded accent-[#123B67]"
                  />
                  <label htmlFor="hero-enabled-toggle" className="font-bold text-[#0B1F3A] cursor-pointer">
                    Enabled on Homepage
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingHeroBanner(false);
                    setEditingHeroBanner(null);
                  }}
                  className="px-4 py-2 border border-[#E2E8F0] rounded-lg font-bold text-[#64748B] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer"
                >
                  {editingHeroBanner ? 'Save Hero Banner' : 'Create Hero Banner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================
          MODAL: ADD / EDIT TICKET PACKAGE
         ==================================================== */}
      {(isAddingPackage || editingPackage) && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-2xl w-full p-6 text-xs text-[#111827] shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <div>
                <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase">
                  {editingPackage ? `Edit Package: ${editingPackage.name}` : 'Create Configurable Ticket Package'}
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  Configure reusable or event-specific packages (Standard, General Admission, VIP, Gold, Platinum, Hospitality, or Custom)
                </p>
              </div>
              <button
                onClick={() => {
                  setIsAddingPackage(false);
                  setEditingPackage(null);
                }}
                className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={editingPackage ? handleSavePackage : handleCreatePackage}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Package Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Platinum VIP Hospitality"
                    value={editingPackage ? editingPackage.name : packageForm.name}
                    onChange={(e) =>
                      editingPackage
                        ? setEditingPackage({ ...editingPackage, name: e.target.value })
                        : setPackageForm({ ...packageForm, name: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Package Tier Label</label>
                  <input
                    type="text"
                    placeholder="Standard, General Admission, VIP, Gold, Platinum, Hospitality..."
                    value={editingPackage ? editingPackage.tier : packageForm.tier}
                    onChange={(e) =>
                      editingPackage
                        ? setEditingPackage({ ...editingPackage, tier: e.target.value })
                        : setPackageForm({ ...packageForm, tier: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Associated Event</label>
                  <select
                    value={(editingPackage ? editingPackage.eventId : packageForm.eventId) || ''}
                    onChange={(e) =>
                      editingPackage
                        ? setEditingPackage({ ...editingPackage, eventId: e.target.value })
                        : setPackageForm({ ...packageForm, eventId: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                  >
                    <option value="">All Events (Global Package)</option>
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.id}>{ev.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Package Price ($)</label>
                  <input
                    type="number"
                    min="0"
                    value={editingPackage ? editingPackage.price : packageForm.price}
                    onChange={(e) =>
                      editingPackage
                        ? setEditingPackage({ ...editingPackage, price: Number(e.target.value) })
                        : setPackageForm({ ...packageForm, price: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Available Allocation</label>
                  <input
                    type="number"
                    min="0"
                    value={editingPackage ? editingPackage.availableQuantity : packageForm.availableQuantity}
                    onChange={(e) =>
                      editingPackage
                        ? setEditingPackage({ ...editingPackage, availableQuantity: Number(e.target.value) })
                        : setPackageForm({ ...packageForm, availableQuantity: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Display Order</label>
                  <input
                    type="number"
                    value={editingPackage ? editingPackage.displayOrder : packageForm.displayOrder}
                    onChange={(e) =>
                      editingPackage
                        ? setEditingPackage({ ...editingPackage, displayOrder: Number(e.target.value) })
                        : setPackageForm({ ...packageForm, displayOrder: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Status</label>
                  <select
                    value={editingPackage ? editingPackage.status : packageForm.status}
                    onChange={(e) =>
                      editingPackage
                        ? setEditingPackage({ ...editingPackage, status: e.target.value as any })
                        : setPackageForm({ ...packageForm, status: e.target.value as any })
                    }
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              {/* Independent Package Image */}
              <div className="space-y-1.5">
                <label className="block text-[#0B1F3A] font-bold">
                  Independent Package Image (800 × 500 px)
                </label>
                <div className="flex gap-2">
                  <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold cursor-pointer shrink-0">
                    {uploadingField === 'pkg_image' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>Upload Package Image</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        void handleCloudinaryUpload(file, 'mastrotickets/tickets', 'pkg_image', (url) => {
                          if (editingPackage) {
                            setEditingPackage((prev) => (prev ? { ...prev, imageUrl: url } : prev));
                          } else {
                            setPackageForm((prev) => ({ ...prev, imageUrl: url }));
                          }
                        });
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    placeholder="Independent Package Image URL"
                    value={(editingPackage ? editingPackage.imageUrl : packageForm.imageUrl) || ''}
                    onChange={(e) =>
                      editingPackage
                        ? setEditingPackage({ ...editingPackage, imageUrl: e.target.value })
                        : setPackageForm({ ...packageForm, imageUrl: e.target.value })
                    }
                    className="flex-1 px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#64748B] font-bold mb-1">Package Description</label>
                <textarea
                  rows={2}
                  value={editingPackage ? editingPackage.description : packageForm.description}
                  onChange={(e) =>
                    editingPackage
                      ? setEditingPackage({ ...editingPackage, description: e.target.value })
                      : setPackageForm({ ...packageForm, description: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
              </div>

              {/* Editable Package Features & Benefits */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-2">
                  <label className="block text-[#0B1F3A] font-bold">Package Features</label>
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {(editingPackage ? editingPackage.features : packageForm.features).map((f, idx) => (
                      <div key={idx} className="flex items-center justify-between bg-white px-2 py-1 rounded border border-[#E2E8F0]">
                        <span>{f}</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingPackage) {
                              setEditingPackage({
                                ...editingPackage,
                                features: editingPackage.features.filter((_, i) => i !== idx),
                              });
                            } else {
                              setPackageForm({
                                ...packageForm,
                                features: packageForm.features.filter((_, i) => i !== idx),
                              });
                            }
                          }}
                          className="text-red-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Add feature..."
                      value={editingPackage ? editPkgFeatureInput : newPkgFeatureInput}
                      onChange={(e) =>
                        editingPackage ? setEditPkgFeatureInput(e.target.value) : setNewPkgFeatureInput(e.target.value)
                      }
                      className="flex-1 px-2 py-1 bg-white border border-[#E2E8F0] rounded text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (editingPackage && editPkgFeatureInput.trim()) {
                          setEditingPackage({
                            ...editingPackage,
                            features: [...editingPackage.features, editPkgFeatureInput.trim()],
                          });
                          setEditPkgFeatureInput('');
                        } else if (!editingPackage && newPkgFeatureInput.trim()) {
                          setPackageForm({
                            ...packageForm,
                            features: [...packageForm.features, newPkgFeatureInput.trim()],
                          });
                          setNewPkgFeatureInput('');
                        }
                      }}
                      className="px-2.5 py-1 bg-[#0B1F3A] text-white rounded font-bold text-xs cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                </div>

                <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-2">
                  <label className="block text-[#0B1F3A] font-bold">Package Benefits</label>
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {(editingPackage ? editingPackage.benefits : packageForm.benefits).map((b, idx) => (
                      <div key={idx} className="flex items-center justify-between bg-white px-2 py-1 rounded border border-[#E2E8F0]">
                        <span>{b}</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingPackage) {
                              setEditingPackage({
                                ...editingPackage,
                                benefits: editingPackage.benefits.filter((_, i) => i !== idx),
                              });
                            } else {
                              setPackageForm({
                                ...packageForm,
                                benefits: packageForm.benefits.filter((_, i) => i !== idx),
                              });
                            }
                          }}
                          className="text-red-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Add benefit..."
                      value={editingPackage ? editPkgBenefitInput : newPkgBenefitInput}
                      onChange={(e) =>
                        editingPackage ? setEditPkgBenefitInput(e.target.value) : setNewPkgBenefitInput(e.target.value)
                      }
                      className="flex-1 px-2 py-1 bg-white border border-[#E2E8F0] rounded text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (editingPackage && editPkgBenefitInput.trim()) {
                          setEditingPackage({
                            ...editingPackage,
                            benefits: [...editingPackage.benefits, editPkgBenefitInput.trim()],
                          });
                          setEditPkgBenefitInput('');
                        } else if (!editingPackage && newPkgBenefitInput.trim()) {
                          setPackageForm({
                            ...packageForm,
                            benefits: [...packageForm.benefits, newPkgBenefitInput.trim()],
                          });
                          setNewPkgBenefitInput('');
                        }
                      }}
                      className="px-2.5 py-1 bg-[#123B67] text-white rounded font-bold text-xs cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingPackage(false);
                    setEditingPackage(null);
                  }}
                  className="px-4 py-2 border border-[#E2E8F0] rounded-lg font-bold text-[#64748B] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer"
                >
                  {editingPackage ? 'Save Package' : 'Create Package'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================
          MODAL: COMPOSE EMAIL
         ==================================================== */}
      {isComposingEmail && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-xl w-full p-6 text-xs text-[#111827] shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase flex items-center gap-2">
                <Mail className="w-5 h-5 text-[#123B67]" />
                <span>Write Official Email (Resend SMTP)</span>
              </h3>
              <button onClick={() => setIsComposingEmail(false)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSendEmail} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Recipient Email</label>
                  <input
                    type="email"
                    required
                    placeholder="customer@example.com"
                    value={emailForm.recipientEmail}
                    onChange={(e) => setEmailForm({ ...emailForm, recipientEmail: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Recipient Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Sultan Al-Nuaimi"
                    value={emailForm.recipientName}
                    onChange={(e) => setEmailForm({ ...emailForm, recipientName: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#64748B] font-bold mb-1">Email Template / Type</label>
                <select
                  value={emailForm.template}
                  onChange={(e) => setEmailForm({ ...emailForm, template: e.target.value as any })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                >
                  <option value="custom_announcement">Official Promoter Announcement</option>
                  <option value="race_schedule_update">Race Schedule & Gates Timing Update</option>
                  <option value="ticket_delivery">Barcoded E-Ticket Delivery</option>
                  <option value="customer_support">VIP Concierge & Hospitality Response</option>
                </select>
              </div>

              <div>
                <label className="block text-[#64748B] font-bold mb-1">Subject Line</label>
                <input
                  type="text"
                  required
                  placeholder="Important Notice: Event Schedule & Entry Information"
                  value={emailForm.subject}
                  onChange={(e) => setEmailForm({ ...emailForm, subject: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block text-[#64748B] font-bold mb-1">Message Body</label>
                <textarea
                  rows={5}
                  required
                  placeholder="Dear valued attendee, your official event admission pass is confirmed..."
                  value={emailForm.bodyText}
                  onChange={(e) => setEmailForm({ ...emailForm, bodyText: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs leading-relaxed"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setIsComposingEmail(false)}
                  className="px-4 py-2 border border-[#E2E8F0] rounded-lg font-bold text-[#64748B] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer shadow-xs flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send Email</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================
          MODAL: CREATE DISCOUNT
         ==================================================== */}
      {isAddingDiscount && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full p-6 text-xs text-[#111827] shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase">
                Create Promotional Discount
              </h3>
              <button onClick={() => setIsAddingDiscount(false)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateDiscount} className="space-y-3">
              <div>
                <label className="block text-[#64748B] font-bold mb-1">Coupon Code (Uppercase)</label>
                <input
                  type="text"
                  required
                  placeholder="YAS2026"
                  value={discountForm.code}
                  onChange={(e) => setDiscountForm({ ...discountForm, code: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs font-mono font-bold uppercase"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Discount %</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={discountForm.discountPercent}
                    onChange={(e) => setDiscountForm({ ...discountForm, discountPercent: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Max Usages</label>
                  <input
                    type="number"
                    required
                    value={discountForm.maxUsage}
                    onChange={(e) => setDiscountForm({ ...discountForm, maxUsage: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Min Spend ($)</label>
                  <input
                    type="number"
                    value={discountForm.minSpend}
                    onChange={(e) => setDiscountForm({ ...discountForm, minSpend: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Valid Until Date</label>
                  <input
                    type="date"
                    required
                    value={discountForm.validUntil}
                    onChange={(e) => setDiscountForm({ ...discountForm, validUntil: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setIsAddingDiscount(false)}
                  className="px-4 py-2 border border-[#E2E8F0] rounded-lg font-bold text-[#64748B] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer shadow-xs"
                >
                  Create Code
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================
          MODAL: ORDER DETAILS
         ==================================================== */}
      {selectedOrderDetails && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-2xl w-full p-6 text-xs text-[#111827] shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <div>
                <h3 className="font-sports font-black text-xl text-[#0B1F3A] uppercase">
                  Order Breakdown #{selectedOrderDetails.orderNumber}
                </h3>
                <span className="text-xs text-[#64748B]">Created on {new Date(selectedOrderDetails.createdAt).toLocaleString()}</span>
              </div>
              <button onClick={() => setSelectedOrderDetails(null)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 p-4 bg-[#F5F7FA] rounded-xl border border-[#E2E8F0]">
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#64748B] block mb-1">Customer Information</span>
                  <div className="font-bold text-[#0B1F3A]">{selectedOrderDetails.customerName}</div>
                  <div className="font-mono text-[#64748B]">{selectedOrderDetails.customerEmail}</div>
                  <div className="text-[#64748B]">{selectedOrderDetails.customerPhone}</div>
                  <div className="text-[#64748B]">{selectedOrderDetails.customerCountry}</div>
                </div>

                <div>
                  <span className="text-[10px] uppercase font-bold text-[#64748B] block mb-1">Financial & Gateway</span>
                  <div className="font-bold text-[#15803D] font-mono text-base">{formatPrice(selectedOrderDetails.total)}</div>
                  <div className="text-[#64748B]">
                    Payment: {selectedOrderDetails.paymentMethod || 'Stripe Hosted Checkout'}
                    {selectedOrderDetails.cardLast4 ? ` (•••• ${selectedOrderDetails.cardLast4})` : ''}
                  </div>
                  {selectedOrderDetails.paymentId && (
                    <div className="font-mono text-[10px] text-[#94A3B8] break-all">
                      Payment ID: {selectedOrderDetails.paymentId}
                    </div>
                  )}
                  {selectedOrderDetails.stripeSessionId && (
                    <div className="font-mono text-[10px] text-[#94A3B8] break-all">
                      Session ID: {selectedOrderDetails.stripeSessionId}
                    </div>
                  )}
                  {selectedOrderDetails.failureReason && (
                    <div className="text-[10px] text-red-600 mt-0.5">
                      Reason: {selectedOrderDetails.failureReason}
                    </div>
                  )}
                  <div className="mt-1">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      selectedOrderDetails.status === 'confirmed' || selectedOrderDetails.status === 'paid'
                        ? 'bg-[#15803D]/10 text-[#15803D]'
                        : selectedOrderDetails.status === 'pending_payment'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-red-50 text-red-600'
                    }`}>
                      {selectedOrderDetails.status}
                    </span>
                  </div>
                </div>
              </div>

              {/* Tickets Issued with Barcodes */}
              <div>
                <h4 className="font-sports font-bold text-sm text-[#0B1F3A] uppercase mb-2">
                  Issued E-Ticket Passes ({selectedOrderDetails.tickets.length})
                </h4>
                <div className="space-y-2">
                  {selectedOrderDetails.tickets.map((tkt, idx) => (
                    <div key={idx} className="p-3 bg-white border border-[#E2E8F0] rounded-lg flex items-center justify-between">
                      <div>
                        <div className="font-bold text-[#0B1F3A]">{tkt.eventName}</div>
                        <div className="text-[11px] text-[#64748B]">{tkt.category} · {tkt.section}</div>
                        <div className="font-mono text-[10px] text-[#123B67] mt-0.5">Attendee: {tkt.attendeeName}</div>
                      </div>
                      <div className="text-right">
                        <span className="font-mono text-xs font-black bg-[#F5F7FA] px-2 py-1 rounded border border-[#E2E8F0] tracking-widest block">
                          {tkt.barcode}
                        </span>
                        <span className="text-[10px] text-[#15803D] font-semibold mt-1 inline-block">Gate Ready</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  onClick={() => {
                    handleResendEmail(selectedOrderDetails.id);
                  }}
                  className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer shadow-xs"
                >
                  Resend Confirmation Email
                </button>
                <button
                  onClick={() => setSelectedOrderDetails(null)}
                  className="px-4 py-2 border border-[#E2E8F0] rounded-lg font-bold text-[#64748B] hover:bg-[#F5F7FA] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================
          MODAL: EVENT DETAILS INSPECTION
         ==================================================== */}
      {selectedEventDetails && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-xl w-full p-6 text-xs text-[#111827] shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <div>
                <span className="inline-block px-2 py-0.5 bg-[#0B1F3A] text-white text-[10px] font-bold uppercase rounded mb-1">
                  {selectedEventDetails.categoryName || EVENT_TYPE_LABELS[selectedEventDetails.eventType || 'motorsport']}
                </span>
                <h3 className="font-sports font-black text-xl text-[#0B1F3A] uppercase">
                  {selectedEventDetails.name}
                </h3>
                <span className="text-xs text-[#64748B]">
                  {selectedEventDetails.venueName || selectedEventDetails.circuit} · {selectedEventDetails.city || selectedEventDetails.location}, {selectedEventDetails.country} · {selectedEventDetails.dates}
                </span>
              </div>
              <button onClick={() => setSelectedEventDetails(null)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              {(selectedEventDetails.detailBannerImage || selectedEventDetails.banner) && (
                <div className="h-44 rounded-xl overflow-hidden relative border border-[#E2E8F0]">
                  <img
                    src={selectedEventDetails.detailBannerImage || selectedEventDetails.banner}
                    alt={selectedEventDetails.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 p-3 bg-[#F5F7FA] rounded-xl border border-[#E2E8F0] text-center">
                <div>
                  <span className="text-[10px] text-[#64748B] uppercase block">Status</span>
                  <span className="font-bold text-[#0B1F3A] uppercase text-xs">{selectedEventDetails.status}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[#64748B] uppercase block">Starting Price</span>
                  <span className="font-bold text-[#15803D] font-mono text-xs">{formatPrice(selectedEventDetails.startingPrice)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[#64748B] uppercase block">Organizer</span>
                  <span className="font-bold text-[#123B67] text-xs truncate block">{selectedEventDetails.organizer || 'Official Promoter'}</span>
                </div>
              </div>

              <p className="text-xs text-[#64748B] leading-relaxed">
                {selectedEventDetails.description}
              </p>

              {selectedEventDetails.circuitMapSvg && (
                <div className="p-3 bg-[#F5F7FA] rounded-xl border border-[#E2E8F0] space-y-2">
                  <span className="text-[10px] font-bold text-[#0B1F3A] uppercase tracking-wider block">
                    Venue / Seating Layout Map
                  </span>
                  <div className="bg-white border border-[#E2E8F0] rounded-lg p-2 max-h-56 overflow-hidden flex items-center justify-center">
                    <img
                      src={selectedEventDetails.circuitMapSvg}
                      alt={`${selectedEventDetails.venueName || selectedEventDetails.circuit} Venue Map`}
                      className="max-h-52 w-auto object-contain"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-3 border-t border-[#E2E8F0]">
                <button
                  onClick={() => setSelectedEventDetails(null)}
                  className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer shadow-xs"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
