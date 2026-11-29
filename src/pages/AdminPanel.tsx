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
  IssuedTicket,
  DEFAULT_RACE_DAY_OPTIONS,
} from '../types';
import { runCompleteFunctionalAudit, FullAuditReport } from '../services/qaAuditRunner';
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
  RotateCcw,
  Lock,
  LogOut,
  ExternalLink,
  Layers,
  Sparkles,
  FileText,
  Database,
  Play,
  CheckSquare,
  AlertTriangle,
  RefreshCw,
  Printer,
  Upload,
  Loader2,
  Image as ImageIcon
} from 'lucide-react';

interface AdminPanelProps {
  navigate: (path: string) => void;
  initialTab?: 'dashboard' | 'events' | 'tickets' | 'categories' | 'orders' | 'emails' | 'discounts' | 'audit' | 'ledger' | 'qa_runner' | 'system';
  initialOrderId?: string;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ navigate, initialTab = 'dashboard', initialOrderId }) => {
  const {
    events,
    tickets,
    categories,
    raceDayOptions,
    orders,
    discounts,
    emailJobs,
    auditLogs,
    inventoryLedger,
    reservations,
    formatPrice,
    currentUser,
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

  // Sync verified Firebase Admin session with server-side Bearer session & flush LocalStorage cache to Firestore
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
      showToast('Image uploaded to Cloudinary successfully.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Cloudinary upload failed.';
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

      // Fallback check for verified Firebase Admin accounts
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

  const [activeTab, setActiveTab] = useState<
    'dashboard' | 'events' | 'tickets' | 'categories' | 'orders' | 'emails' | 'discounts' | 'audit' | 'ledger' | 'qa_runner' | 'system'
  >(initialTab);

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
  const [isComposingEmail, setIsComposingEmail] = useState(false);
  const [selectedOrderDetails, setSelectedOrderDetails] = useState<Order | null>(null);
  const [selectedEventDetails, setSelectedEventDetails] = useState<GrandPrixEvent | null>(null);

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
  const [ticketSubTab, setTicketSubTab] = useState<'catalog' | 'issued_passes'>('catalog');

  const [eventSearch, setEventSearch] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');

  // QA Audit runner state
  const [qaAuditReport, setQaAuditReport] = useState<FullAuditReport | null>(null);
  const [isRunningAudit, setIsRunningAudit] = useState(false);

  const handleRunAudit = async () => {
    setIsRunningAudit(true);
    const report = await runCompleteFunctionalAudit();
    setQaAuditReport(report);
    setIsRunningAudit(false);
    showToast(`Audit completed: ${report.passedCount}/${report.totalTests} tests passed in ${report.durationMs}ms.`);
  };

  // New Event Form State
  const [eventForm, setEventForm] = useState({
    name: '',
    officialTitle: '',
    circuit: '',
    location: '',
    country: '',
    countryCode: 'AE',
    flag: '🇦🇪',
    dates: 'Dec 04 - Dec 06, 2026',
    startDate: '2026-12-04',
    endDate: '2026-12-06',
    round: 24,
    season: 2026,
    timezone: 'Asia/Dubai',
    banner: 'https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?auto=format&fit=crop&w=1400&q=80',
    circuitMapSvg: '',
    description: 'Official Formula 1 Etihad Airways Abu Dhabi Grand Prix season finale at Yas Marina Circuit featuring shaded grandstands, VIP hospitality, and Yasalam After-Race Concerts at Etihad Park.',
    status: 'published' as const,
    startingPrice: 350,
    featured: true,
    lapDistance: '5.281 km',
    numberOfLaps: 58,
    raceDistance: '306.183 km',
    lapRecord: {
      time: '1:26.103',
      driver: 'Max Verstappen',
      year: 2021
    },
    schedule: [
      {
        day: 'Friday',
        date: 'Dec 04, 2026',
        sessions: [
          { name: 'Practice 1', time: '13:30 - 14:30', type: 'practice' as const },
          { name: 'Practice 2 (Twilight)', time: '17:00 - 18:00', type: 'practice' as const },
          { name: 'Yasalam After-Race Concert (Etihad Park)', time: '20:30 - 23:30', type: 'concert' as const }
        ]
      },
      {
        day: 'Saturday',
        date: 'Dec 05, 2026',
        sessions: [
          { name: 'Practice 3', time: '14:30 - 15:30', type: 'practice' as const },
          { name: 'Qualifying (Under Floodlights)', time: '18:00 - 19:00', type: 'qualifying' as const },
          { name: 'Yasalam After-Race Concert (Etihad Park)', time: '20:30 - 23:45', type: 'concert' as const }
        ]
      },
      {
        day: 'Sunday',
        date: 'Dec 06, 2026',
        sessions: [
          { name: 'Abu Dhabi Grand Prix Finale (58 Laps)', time: '17:00 - 19:00', type: 'race' as const },
          { name: 'Season Finale After-Race Concert (Etihad Park)', time: '21:00 - 00:00', type: 'concert' as const }
        ]
      }
    ]
  });

  // New Ticket Form State
  const [ticketForm, setTicketForm] = useState({
    name: '',
    eventId: events[0]?.id || '',
    category: 'grandstand' as TicketCategory,
    raceDay: '3-Day Package' as RaceDayOption,
    section: 'Main Grandstand Shaded',
    description: 'Premium shaded grandstand at Yas Marina Circuit in Abu Dhabi with views of the starting grid, pit lane, podium ceremony, and Yasalam After-Race Concert access at Etihad Park.',
    price: 490,
    fee: 25,
    capacity: 250,
    availableQuantity: 250,
    features: 'Shaded Grandstand Seating, Yasalam After-Race Concert Access, F1 Fanzone & Oasis Entry, Mobile Ticket Transfer',
    isAssignedSeating: true,
    deliveryType: 'instant_eticket' as const,
    status: 'available' as const,
    maxPerOrder: 8,
    imageUrl: '',
    vatIncluded: true,
    vatRate: 5
  });

  // Category Form State
  const [categoryForm, setCategoryForm] = useState<{
    name: string;
    slug: string;
    description: string;
    badgeColor: string;
    raceDayOptions: string[];
  }>({
    name: '',
    slug: '',
    description: '',
    badgeColor: '#0B1F3A',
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
      setTicketForm((prev) => ({ ...prev, eventId: events[0].id }));
    }
  }, [events, ticketForm.eventId]);

  // Handle Save Event
  const handleSaveEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingField) return;
    if (editingEvent) {
      if (editingEvent.banner.startsWith('blob:') || editingEvent.circuitMapSvg?.startsWith('blob:')) {
        setUploadError('Please wait for the Cloudinary image upload to finish before saving.');
        return;
      }
      updateEvent(editingEvent);
      setEditingEvent(null);
      setUploadError(null);
      showToast(`Event "${editingEvent.name}" updated and saved to Firestore.`);
    }
  };

  const handleCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingField || !eventForm.name.trim()) return;
    if (eventForm.banner.startsWith('blob:') || eventForm.circuitMapSvg?.startsWith('blob:')) {
      setUploadError('Please wait for the Cloudinary image upload to finish before saving.');
      return;
    }
    createEvent(eventForm);
    setIsAddingEvent(false);
    setUploadError(null);
    showToast(`Event "${eventForm.name}" created and saved to Firestore.`);
    // Reset form
    setEventForm({
      ...eventForm,
      name: '',
      circuit: '',
      location: '',
      country: '',
      circuitMapSvg: ''
    });
  };

  const handleDeleteEvent = (id: string, name: string) => {
    if (window.confirm(`Are you sure you want to delete event "${name}"? All associated tickets will also be deleted.`)) {
      deleteEvent(id);
      showToast(`Event "${name}" deleted.`);
    }
  };

  // Handle Save Ticket
  const handleSaveTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingField) return;
    if (editingTicket) {
      if (editingTicket.imageUrl?.startsWith('blob:')) {
        setUploadError('Please wait for the Cloudinary image upload to finish before saving.');
        return;
      }
      updateTicket(editingTicket);
      setEditingTicket(null);
      setUploadError(null);
      showToast(`Ticket "${editingTicket.name}" updated and saved to Firestore.`);
    }
  };

  const handleCreateTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingField || !ticketForm.name.trim()) return;
    if (ticketForm.imageUrl.startsWith('blob:')) {
      setUploadError('Please wait for the Cloudinary image upload to finish before saving.');
      return;
    }
    const targetEventId = ticketForm.eventId || events[0]?.id || 'gp-abu-dhabi-2026';
    const targetCategory = ticketForm.category || categories[0]?.slug || 'grandstand';
    const allowedDays = getRaceDayOptionsForCategory(targetCategory);
    const targetRaceDay = ticketForm.raceDay || allowedDays[0] || '3-Day Package';
    const featuresArray = ticketForm.features
      .split(',')
      .map((f) => f.trim())
      .filter(Boolean);

    const created = createTicket({
      ...ticketForm,
      eventId: targetEventId,
      category: targetCategory,
      raceDay: targetRaceDay,
      section: ticketForm.section.trim() || 'Main Grandstand Shaded',
      capacity: Math.max(Number(ticketForm.capacity) || 0, Number(ticketForm.availableQuantity) || 0),
      availableQuantity: Math.max(0, Number(ticketForm.availableQuantity) || 0),
      features: featuresArray
    });
    setIsAddingTicket(false);
    setUploadError(null);
    showToast(`Ticket "${created.name}" saved to Firestore & LocalStorage cache.`);
    setTicketForm({
      ...ticketForm,
      eventId: targetEventId,
      category: targetCategory,
      raceDay: targetRaceDay,
      name: '',
      section: 'Main Grandstand Shaded',
      price: 350,
      imageUrl: ''
    });
  };

  const handleDeleteTicket = (id: string, name: string) => {
    if (window.confirm(`Are you sure you want to delete ticket "${name}"?`)) {
      deleteTicket(id);
      showToast(`Ticket "${name}" deleted.`);
    }
  };

  // Handle Category Actions
  const openAddCategoryModal = () => {
    setCategoryForm({
      name: '',
      slug: '',
      description: '',
      badgeColor: '#0B1F3A',
      raceDayOptions: [...raceDayOptions],
    });
    setNewCategoryRaceDayInput('');
    setIsAddingCategory(true);
  };

  const openEditCategoryModal = (cat: EventCategory) => {
    setEditingCategory({
      ...cat,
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
      raceDayOptions: cleanedDays.length > 0 ? cleanedDays : [...raceDayOptions],
    });
    setIsAddingCategory(false);
    showToast(`Category "${categoryForm.name}" added with ${cleanedDays.length || raceDayOptions.length} race day option(s).`);
    setCategoryForm({
      name: '',
      slug: '',
      description: '',
      badgeColor: '#0B1F3A',
      raceDayOptions: [...raceDayOptions],
    });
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
      showToast(`Category "${editingCategory.name}" and its race day options updated.`);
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
      showToast(`Race day option "${trimmed}" already exists.`);
      return;
    }
    const next = [...raceDayOptions, trimmed];
    updateRaceDayOptions(next);
    setGlobalRaceDayInput('');
    showToast(`Added race day option "${trimmed}".`);
  };

  const handleSaveGlobalRaceDayEdit = (idx: number) => {
    const trimmed = editingGlobalRaceDayValue.trim();
    if (!trimmed) return;
    const oldVal = raceDayOptions[idx];
    const next = raceDayOptions.map((opt, i) => (i === idx ? trimmed : opt));
    updateRaceDayOptions(next);
    // Sync across categories that used the old option label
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
    showToast(`Updated race day option "${oldVal}" → "${trimmed}".`);
  };

  const handleRemoveGlobalRaceDayOption = (optToRemove: string) => {
    if (raceDayOptions.length <= 1) {
      showToast('At least one race day option must remain.');
      return;
    }
    const next = raceDayOptions.filter((o) => o !== optToRemove);
    updateRaceDayOptions(next);
    showToast(`Removed race day option "${optToRemove}".`);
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

  // Filtered Tickets
  const filteredTickets = tickets.filter((t) => {
    if (ticketEventFilter !== 'all' && t.eventId !== ticketEventFilter) return false;
    if (ticketCategoryFilter !== 'all' && t.category !== ticketCategoryFilter) return false;
    if (ticketSearch.trim()) {
      const q = ticketSearch.toLowerCase();
      return (
        t.name.toLowerCase().includes(q) ||
        t.section.toLowerCase().includes(q) ||
        t.raceDay.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Filtered Events
  const filteredEvents = events.filter((e) => {
    if (!eventSearch.trim()) return true;
    const q = eventSearch.toLowerCase();
    return (
      e.name.toLowerCase().includes(q) ||
      e.circuit.toLowerCase().includes(q) ||
      e.country.toLowerCase().includes(q)
    );
  });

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
            { id: 'dashboard', label: 'Dashboard Overview', icon: LayoutDashboard },
            { id: 'events', label: 'Events', icon: Calendar, badge: events.length },
            { id: 'tickets', label: 'Tickets & Verification', icon: Ticket, badge: tickets.length },
            { id: 'ledger', label: 'Inventory Ledger', icon: Database, badge: inventoryLedger.length },
            { id: 'categories', label: 'Categories & Sectors', icon: Layers, badge: categories.length },
            { id: 'orders', label: 'Bookings & Orders', icon: ShoppingBag, badge: orders.length },
            { id: 'emails', label: 'Email Writing & Queue', icon: Mail, badge: emailJobs.length },
            { id: 'discounts', label: 'Promo & Discounts', icon: Tag, badge: discounts.length },
            { id: 'audit', label: 'Audit Security Log', icon: History, badge: auditLogs.length },
            { id: 'qa_runner', label: 'QA Lifecycle Audit', icon: Play },
            { id: 'system', label: 'System & API Health', icon: ShieldCheck }
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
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
                  Live commerce metrics from Cloud Firestore and verified Stripe transactions.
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
                    <span>+18.4% live pace</span>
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
                    Available grandstand seats
                  </div>
                </div>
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
                              o.status === 'confirmed' ? 'bg-[#15803D]/10 text-[#15803D]' : 'bg-red-50 text-red-600'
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
                    Events ({filteredEvents.length})
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Manage event listings, dates, venues/circuits, starting prices, and banner visuals.
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search events..."
                      value={eventSearch}
                      onChange={(e) => setEventSearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#111827] focus:border-[#123B67] focus:outline-none"
                    />
                  </div>

                  <button
                    onClick={() => setIsAddingEvent(true)}
                    className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Event</span>
                  </button>
                </div>
              </div>

              {/* Events Table */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#F5F7FA] border-b border-[#E2E8F0] text-[#64748B] font-bold">
                      <th className="p-3.5">Round</th>
                      <th className="p-3.5">Event Name</th>
                      <th className="p-3.5">Venue / Circuit & Location</th>
                      <th className="p-3.5">Dates</th>
                      <th className="p-3.5">Starting Price</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredEvents.map((evt) => (
                      <tr key={evt.id} className="hover:bg-[#F5F7FA]">
                        <td className="p-3.5 font-mono font-bold text-[#163A63]">R{evt.round}</td>
                        <td className="p-3.5">
                          <div className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
                            <span>{evt.flag}</span>
                            <span>{evt.name}</span>
                          </div>
                          {evt.featured && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.2 bg-[#123B67]/10 text-[#123B67] rounded text-[10px] font-bold">
                              Featured Race
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-[#64748B]">
                          <div>{evt.circuit}</div>
                          <div className="text-[11px]">{evt.location}, {evt.country}</div>
                        </td>
                        <td className="p-3.5 text-[#111827]">{evt.dates}</td>
                        <td className="p-3.5 font-mono font-bold text-[#111827]">{formatPrice(evt.startingPrice)}</td>
                        <td className="p-3.5">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-[#15803D]/10 text-[#15803D]">
                            {evt.status}
                          </span>
                        </td>
                        <td className="p-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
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
                    ))}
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
                    Manage covered grandstands, hill admission passes, VIP tiers, and real-time seat capacities.
                  </p>
                </div>

                <button
                  onClick={() => setIsAddingTicket(true)}
                  className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0 self-start sm:self-auto"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Ticket</span>
                </button>
              </div>

              {/* Subtab Switcher */}
              <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-2">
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

              {ticketSubTab === 'catalog' ? (
                <>
                  {/* Filters toolbar */}
                  <div className="bg-white border border-[#E2E8F0] rounded-xl p-3 sm:p-4 flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-[200px] relative">
                  <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search ticket name, grandstand, day..."
                    value={ticketSearch}
                    onChange={(e) => setTicketSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs text-[#111827] focus:border-[#123B67] focus:outline-none"
                  />
                </div>

                <div className="w-48">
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

                <div className="w-44">
                  <select
                    value={ticketCategoryFilter}
                    onChange={(e) => setTicketCategoryFilter(e.target.value)}
                    className="w-full px-3 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs text-[#111827] focus:border-[#123B67] focus:outline-none cursor-pointer"
                  >
                    <option value="all">All Categories</option>
                    <option value="grandstand">Covered Grandstand</option>
                    <option value="general_admission">General Admission</option>
                    <option value="weekend_bundle">Weekend 3-Day Bundle</option>
                    <option value="vip_hospitality">VIP Hospitality</option>
                    <option value="concert">Concert Access</option>
                  </select>
                </div>
              </div>

              {/* Tickets Table */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#F5F7FA] border-b border-[#E2E8F0] text-[#64748B] font-bold">
                      <th className="p-3.5">Ticket Name</th>
                      <th className="p-3.5">Category & Sector</th>
                      <th className="p-3.5">Race Day</th>
                      <th className="p-3.5">Price</th>
                      <th className="p-3.5">Inventory</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredTickets.map((t) => (
                      <tr key={t.id} className="hover:bg-[#F5F7FA]">
                        <td className="p-3.5">
                          <div className="font-bold text-[#0B1F3A]">{t.name}</div>
                          <div className="text-[11px] text-[#64748B]">{t.deliveryType}</div>
                        </td>
                        <td className="p-3.5">
                          <span className="font-mono text-[11px] uppercase bg-[#123B67]/10 text-[#123B67] px-2 py-0.5 rounded font-bold">
                            {t.category}
                          </span>
                          <div className="text-[11px] text-[#64748B] mt-0.5">{t.section}</div>
                        </td>
                        <td className="p-3.5 font-medium text-[#111827]">{t.raceDay}</td>
                        <td className="p-3.5 font-mono font-bold text-[#0B1F3A]">
                          {formatPrice(t.price)}
                          <span className="text-[10px] text-[#64748B] block font-normal">+ {formatPrice(t.fee)} fee</span>
                        </td>
                        <td className="p-3.5">
                          <div className="font-mono font-bold text-[#111827]">
                            {t.availableQuantity} / {t.capacity}
                          </div>
                          <div className="w-24 h-1.5 bg-[#E2E8F0] rounded-full mt-1 overflow-hidden">
                            <div
                              className="h-full bg-[#15803D]"
                              style={{ width: `${Math.min(100, (t.availableQuantity / t.capacity) * 100)}%` }}
                            />
                          </div>
                        </td>
                        <td className="p-3.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            t.status === 'available' ? 'bg-[#15803D]/10 text-[#15803D]' : 'bg-amber-50 text-amber-700'
                          }`}>
                            {t.status}
                          </span>
                        </td>
                        <td className="p-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => setEditingTicket(t)}
                              title="Edit Ticket"
                              className="p-1.5 bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#123B67] rounded cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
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
                    ))}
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
                    <th className="p-3.5">Event & Grandstand</th>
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
              4. CATEGORIES & SECTORS
             ========================================== */}
          {activeTab === 'categories' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                    Ticket Categories & Grandstand Sectors ({categories.length})
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Manage ticket categories and customize the Race Day Options available when adding or editing tickets.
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

              {/* Editable Race Day Options Manager on Category Creation Page */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#123B67]" />
                      <h3 className="font-sports font-bold text-base text-[#0B1F3A] uppercase">
                        Race Day Options Configuration ({raceDayOptions.length})
                      </h3>
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Add, rename, or remove Race Day Options used in the Add Ticket and Edit Ticket dropdowns and assigned to categories.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      updateRaceDayOptions([...DEFAULT_RACE_DAY_OPTIONS]);
                      showToast('Reset default Race Day Options.');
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
                            title="Edit Race Day Option"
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
                            title="Delete Race Day Option"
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
                    placeholder="Add new Race Day Option (e.g. 3-Day Package, Weekend Pass, Sunday, Sprint Shootout...)"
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
                    <span>Add Race Day Option</span>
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
                        <h3 className="font-sports font-bold text-base text-[#0B1F3A] uppercase mt-2">
                          {cat.name}
                        </h3>
                        <p className="text-xs text-[#64748B] mt-1.5 leading-relaxed">
                          {cat.description}
                        </p>

                        <div className="mt-3 pt-3 border-t border-[#F1F5F9]">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1.5">
                            Race Day Options ({catRaceDays.length})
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
                          Edit Category & Race Days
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
              QA LIFECYCLE AUDIT RUNNER
             ========================================== */}
          {activeTab === 'qa_runner' && (
            <div className="space-y-6 max-w-6xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                    Automated Booking Lifecycle & Verification Audit
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Execute automated integration verification across ticket reservations, Stripe sessions, idempotency, ticket collision prevention, and public enquiry PII redaction.
                  </p>
                </div>

                <button
                  onClick={handleRunAudit}
                  disabled={isRunningAudit}
                  className="px-5 py-2.5 bg-[#123B67] hover:bg-[#1D5288] disabled:opacity-50 text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-xs shrink-0"
                >
                  <Play className={`w-4 h-4 ${isRunningAudit ? 'animate-spin' : ''}`} />
                  <span>{isRunningAudit ? 'Running Test Suites...' : 'Run Functional Audit Suite'}</span>
                </button>
              </div>

              {/* Status Header Cards */}
              {qaAuditReport && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 animate-in fade-in duration-300">
                  <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-2xs">
                    <span className="text-[10px] text-[#64748B] font-bold uppercase tracking-wider block">Total Tests</span>
                    <span className="font-sports font-black text-2xl text-[#0B1F3A] mt-1 block">
                      {qaAuditReport.totalTests}
                    </span>
                  </div>

                  <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-2xs">
                    <span className="text-[10px] text-[#64748B] font-bold uppercase tracking-wider block">Passed</span>
                    <span className="font-sports font-black text-2xl text-[#15803D] mt-1 block flex items-center gap-1.5">
                      <CheckCircle2 className="w-5 h-5" />
                      <span>{qaAuditReport.passedCount}</span>
                    </span>
                  </div>

                  <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-2xs">
                    <span className="text-[10px] text-[#64748B] font-bold uppercase tracking-wider block">Failed</span>
                    <span className={`font-sports font-black text-2xl mt-1 block ${qaAuditReport.failedCount > 0 ? 'text-[#B91C1C]' : 'text-[#64748B]'}`}>
                      {qaAuditReport.failedCount}
                    </span>
                  </div>

                  <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-2xs">
                    <span className="text-[10px] text-[#64748B] font-bold uppercase tracking-wider block">Execution Latency</span>
                    <span className="font-sports font-black text-2xl text-[#0B1F3A] mt-1 block font-mono">
                      {qaAuditReport.durationMs}ms
                    </span>
                  </div>
                </div>
              )}

              {/* Test Suites Accordion / Cards */}
              {qaAuditReport ? (
                <div className="space-y-6">
                  {qaAuditReport.suites.map((suite) => (
                    <div key={suite.category} className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs">
                      <div className="bg-[#F5F7FA] border-b border-[#E2E8F0] px-5 py-3 flex items-center justify-between">
                        <span className="font-sports font-black text-sm text-[#0B1F3A] uppercase tracking-wide">
                          {suite.category}
                        </span>
                        <span className="text-xs text-[#15803D] font-bold">
                          {suite.results.filter((r) => r.status === 'passed').length}/{suite.results.length} PASSED
                        </span>
                      </div>

                      <div className="divide-y divide-[#E2E8F0]">
                        {suite.results.map((test) => (
                          <div key={test.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F5F7FA]/50 transition-colors">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className={`w-2 h-2 rounded-full ${test.status === 'passed' ? 'bg-[#15803D]' : 'bg-[#B91C1C]'}`} />
                                <strong className="text-xs text-[#0B1F3A] font-bold">{test.name}</strong>
                                <span className="font-mono text-[10px] text-[#64748B]">({test.executionTimeMs}ms)</span>
                              </div>
                              <p className="text-xs text-[#64748B]">{test.description}</p>
                              <p className="text-xs text-slate-700 font-mono bg-[#F5F7FA] px-2 py-1 rounded inline-block mt-1">
                                {test.details}
                              </p>
                            </div>

                            <div className="shrink-0 self-start sm:self-auto">
                              <span className={`px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 ${
                                test.status === 'passed' ? 'bg-emerald-50 text-[#15803D] border border-emerald-200' : 'bg-red-50 text-red-600 border border-red-200'
                              }`}>
                                {test.status === 'passed' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                                <span>{test.status}</span>
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-white border-2 border-dashed border-[#E2E8F0] rounded-xl p-8 text-center text-xs text-[#64748B]">
                  <Play className="w-8 h-8 text-[#123B67] mx-auto mb-2 opacity-60" />
                  <p className="font-bold text-sm text-[#0B1F3A]">Functional Audit Ready to Run</p>
                  <p className="mt-1 max-w-md mx-auto">
                    Click "Run Functional Audit Suite" above to test all 14 lifecycle modules in real time.
                  </p>
                </div>
              )}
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
                    <span className="font-bold text-sm text-[#0B1F3A]">Corporate HQ &amp; Abu Dhabi Event Operations</span>
                    <span className="px-2 py-0.5 rounded bg-[#15803D]/10 text-[#15803D] text-[10px] font-bold uppercase">
                      Active
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B]">
                    Headquartered in Budapest, Hungary · Ticketing &amp; Yasalam After-Race Concerts for Yas Marina Circuit, Abu Dhabi (USD $ Checkout).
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
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-2xl w-full p-6 text-xs text-[#111827] shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase">
                Add New Event
              </h3>
              <button onClick={() => setIsAddingEvent(false)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateEvent} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Event Name</label>
                  <input
                    type="text"
                    required
                    placeholder="Formula 1 Etihad Airways Abu Dhabi Grand Prix 2026"
                    value={eventForm.name}
                    onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Venue / Circuit Name</label>
                  <input
                    type="text"
                    required
                    placeholder="Yas Marina Circuit"
                    value={eventForm.circuit}
                    onChange={(e) => setEventForm({ ...eventForm, circuit: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Location / City</label>
                  <input
                    type="text"
                    required
                    placeholder="Yas Island, Abu Dhabi"
                    value={eventForm.location}
                    onChange={(e) => setEventForm({ ...eventForm, location: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Country</label>
                  <input
                    type="text"
                    required
                    placeholder="United Arab Emirates"
                    value={eventForm.country}
                    onChange={(e) => setEventForm({ ...eventForm, country: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Flag Emoji</label>
                  <input
                    type="text"
                    value={eventForm.flag}
                    onChange={(e) => setEventForm({ ...eventForm, flag: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Dates String</label>
                  <input
                    type="text"
                    required
                    placeholder="Dec 04 - Dec 06, 2026"
                    value={eventForm.dates}
                    onChange={(e) => setEventForm({ ...eventForm, dates: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Calendar Round #</label>
                  <input
                    type="number"
                    required
                    value={eventForm.round}
                    onChange={(e) => setEventForm({ ...eventForm, round: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Starting Price ($)</label>
                  <input
                    type="number"
                    required
                    value={eventForm.startingPrice}
                    onChange={(e) => setEventForm({ ...eventForm, startingPrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-[#64748B] font-bold">
                  Event Banner Image (Cloudinary){' '}
                  <span className="text-[10px] font-normal text-[#64748B] block sm:inline sm:ml-1">
                    (Recommended: 1920 × 800 px · 16:9 Widescreen for Hero & Header)
                  </span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold cursor-pointer shrink-0 transition-colors">
                    {uploadingField === 'add_event_banner' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingField === 'add_event_banner' ? 'Uploading...' : 'Upload to Cloudinary'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        void handleCloudinaryUpload(file, 'mastrotickets/events', 'add_event_banner', (url) => {
                          setEventForm((prev) => ({ ...prev, banner: url }));
                        });
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="https://res.cloudinary.com/..."
                    value={eventForm.banner}
                    onChange={(e) => setEventForm({ ...eventForm, banner: e.target.value })}
                    className="flex-1 px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                {uploadError && (
                  <p className="text-[11px] text-red-600 font-medium">{uploadError}</p>
                )}
                {eventForm.banner && !eventForm.banner.startsWith('blob:') && (
                  <div className="flex items-center gap-3 p-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg">
                    <img
                      src={eventForm.banner}
                      alt="Banner preview"
                      className="w-20 h-12 object-cover rounded border border-[#E2E8F0]"
                    />
                    <div className="text-[11px] text-[#475569] truncate">
                      <div className="font-semibold text-[#0B1F3A] flex items-center gap-1">
                        <ImageIcon className="w-3 h-3 text-[#123B67]" />
                        <span>Banner Preview</span>
                      </div>
                      <div className="truncate max-w-sm">{eventForm.banner}</div>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-[#64748B] font-bold">
                  Venue / Circuit Map Image (Optional · Cloudinary){' '}
                  <span className="text-[10px] font-normal text-[#64748B] block sm:inline sm:ml-1">
                    (Recommended: 1200 × 800 px · Clear layout vector/image)
                  </span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold cursor-pointer shrink-0 transition-colors">
                    {uploadingField === 'add_event_venue_map' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingField === 'add_event_venue_map' ? 'Uploading...' : 'Upload Venue / Circuit Map'}</span>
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
                    placeholder="https://res.cloudinary.com/... (Venue or Circuit Map URL)"
                    value={eventForm.circuitMapSvg || ''}
                    onChange={(e) => setEventForm({ ...eventForm, circuitMapSvg: e.target.value })}
                    className="flex-1 px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                  {eventForm.circuitMapSvg && (
                    <button
                      type="button"
                      onClick={() => setEventForm({ ...eventForm, circuitMapSvg: '' })}
                      className="px-2.5 py-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg font-bold text-xs cursor-pointer shrink-0"
                      title="Remove Venue Map"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {eventForm.circuitMapSvg && !eventForm.circuitMapSvg.startsWith('blob:') && (
                  <div className="flex items-center gap-3 p-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg">
                    <img
                      src={eventForm.circuitMapSvg}
                      alt="Venue / Circuit Map preview"
                      className="w-20 h-14 object-contain bg-white rounded border border-[#E2E8F0] p-1"
                    />
                    <div className="text-[11px] text-[#475569] truncate">
                      <div className="font-semibold text-[#0B1F3A] flex items-center gap-1">
                        <ImageIcon className="w-3 h-3 text-[#123B67]" />
                        <span>Venue / Circuit Map Preview</span>
                      </div>
                      <div className="truncate max-w-sm">{eventForm.circuitMapSvg}</div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[#64748B] font-bold mb-1">Description</label>
                <textarea
                  rows={3}
                  value={eventForm.description}
                  onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="evt-featured"
                  checked={eventForm.featured}
                  onChange={(e) => setEventForm({ ...eventForm, featured: e.target.checked })}
                  className="rounded text-[#123B67] accent-[#123B67]"
                />
                <label htmlFor="evt-featured" className="text-[#0B1F3A] font-bold cursor-pointer">
                  Feature on Homepage and Top Banners
                </label>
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
                  Save New Event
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
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-2xl w-full p-6 text-xs text-[#111827] shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase">
                Edit Event: {editingEvent.name}
              </h3>
              <button onClick={() => setEditingEvent(null)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Event Name</label>
                  <input
                    type="text"
                    required
                    value={editingEvent.name}
                    onChange={(e) => setEditingEvent({ ...editingEvent, name: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Venue / Circuit Name</label>
                  <input
                    type="text"
                    required
                    value={editingEvent.circuit}
                    onChange={(e) => setEditingEvent({ ...editingEvent, circuit: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Dates String</label>
                  <input
                    type="text"
                    required
                    value={editingEvent.dates}
                    onChange={(e) => setEditingEvent({ ...editingEvent, dates: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Starting Price ($)</label>
                  <input
                    type="number"
                    required
                    value={editingEvent.startingPrice}
                    onChange={(e) => setEditingEvent({ ...editingEvent, startingPrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Status</label>
                  <select
                    value={editingEvent.status}
                    onChange={(e) => setEditingEvent({ ...editingEvent, status: e.target.value as any })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-[#64748B] font-bold">
                  Event Banner Image (Cloudinary){' '}
                  <span className="text-[10px] font-normal text-[#64748B] block sm:inline sm:ml-1">
                    (Recommended: 1920 × 800 px · 16:9 Widescreen)
                  </span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold cursor-pointer shrink-0 transition-colors">
                    {uploadingField === 'edit_event_banner' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingField === 'edit_event_banner' ? 'Uploading...' : 'Upload to Cloudinary'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        void handleCloudinaryUpload(file, 'mastrotickets/events', 'edit_event_banner', (url) => {
                          setEditingEvent((prev) => {
                            if (!prev) return prev;
                            const updated = { ...prev, banner: url };
                            updateEvent(updated);
                            return updated;
                          });
                        });
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="https://res.cloudinary.com/..."
                    value={editingEvent.banner}
                    onChange={(e) => setEditingEvent({ ...editingEvent, banner: e.target.value })}
                    className="flex-1 px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                {uploadError && (
                  <p className="text-[11px] text-red-600 font-medium">{uploadError}</p>
                )}
                {editingEvent.banner && !editingEvent.banner.startsWith('blob:') && (
                  <div className="flex items-center gap-3 p-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg">
                    <img
                      src={editingEvent.banner}
                      alt="Banner preview"
                      className="w-20 h-12 object-cover rounded border border-[#E2E8F0]"
                    />
                    <div className="text-[11px] text-[#475569] truncate">
                      <div className="font-semibold text-[#0B1F3A] flex items-center gap-1">
                        <ImageIcon className="w-3 h-3 text-[#123B67]" />
                        <span>Banner Preview</span>
                      </div>
                      <div className="truncate max-w-sm">{editingEvent.banner}</div>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-[#64748B] font-bold">
                  Venue / Circuit Map Image (Optional · Cloudinary){' '}
                  <span className="text-[10px] font-normal text-[#64748B] block sm:inline sm:ml-1">
                    (Recommended: 1200 × 800 px · Clear layout)
                  </span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold cursor-pointer shrink-0 transition-colors">
                    {uploadingField === 'edit_event_venue_map' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingField === 'edit_event_venue_map' ? 'Uploading...' : 'Upload Venue / Circuit Map'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        void handleCloudinaryUpload(file, 'mastrotickets/events', 'edit_event_venue_map', (url) => {
                          setEditingEvent((prev) => {
                            if (!prev) return prev;
                            const updated = { ...prev, circuitMapSvg: url };
                            updateEvent(updated);
                            return updated;
                          });
                        });
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    placeholder="https://res.cloudinary.com/... (Venue or Circuit Map URL)"
                    value={editingEvent.circuitMapSvg || ''}
                    onChange={(e) => setEditingEvent({ ...editingEvent, circuitMapSvg: e.target.value })}
                    className="flex-1 px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                  {editingEvent.circuitMapSvg && (
                    <button
                      type="button"
                      onClick={() => setEditingEvent({ ...editingEvent, circuitMapSvg: '' })}
                      className="px-2.5 py-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg font-bold text-xs cursor-pointer shrink-0"
                      title="Remove Venue Map"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {editingEvent.circuitMapSvg && !editingEvent.circuitMapSvg.startsWith('blob:') && (
                  <div className="flex items-center gap-3 p-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg">
                    <img
                      src={editingEvent.circuitMapSvg}
                      alt="Venue / Circuit Map preview"
                      className="w-20 h-14 object-contain bg-white rounded border border-[#E2E8F0] p-1"
                    />
                    <div className="text-[11px] text-[#475569] truncate">
                      <div className="font-semibold text-[#0B1F3A] flex items-center gap-1">
                        <ImageIcon className="w-3 h-3 text-[#123B67]" />
                        <span>Venue / Circuit Map Preview</span>
                      </div>
                      <div className="truncate max-w-sm">{editingEvent.circuitMapSvg}</div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[#64748B] font-bold mb-1">Description</label>
                <textarea
                  rows={3}
                  value={editingEvent.description}
                  onChange={(e) => setEditingEvent({ ...editingEvent, description: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="edit-evt-featured"
                  checked={editingEvent.featured}
                  onChange={(e) => setEditingEvent({ ...editingEvent, featured: e.target.checked })}
                  className="rounded text-[#123B67] accent-[#123B67]"
                />
                <label htmlFor="edit-evt-featured" className="text-[#0B1F3A] font-bold cursor-pointer">
                  Feature on Homepage
                </label>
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
                  Update Event
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================
          MODAL: ADD NEW TICKET
         ==================================================== */}
      {isAddingTicket && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-2xl w-full p-6 text-xs text-[#111827] shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase">
                Add Ticket / Grandstand Pass
              </h3>
              <button onClick={() => setIsAddingTicket(false)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTicket} className="space-y-4">
              <div>
                <label className="block text-[#64748B] font-bold mb-1">Ticket Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. North Grandstand - Turn 5 Covered (3-Day)"
                  value={ticketForm.name}
                  onChange={(e) => setTicketForm({ ...ticketForm, name: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Event</label>
                  <select
                    value={ticketForm.eventId || events[0]?.id || 'abu-dhabi-grand-prix'}
                    onChange={(e) => setTicketForm({ ...ticketForm, eventId: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                  >
                    {events.length > 0 ? (
                      events.map((evt) => (
                        <option key={evt.id} value={evt.id}>
                          {evt.name}
                        </option>
                      ))
                    ) : (
                      <option value="abu-dhabi-grand-prix">Abu Dhabi Grand Prix &amp; After-Race Concerts</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Category</label>
                  <select
                    value={ticketForm.category}
                    onChange={(e) => {
                      const nextCategory = e.target.value as TicketCategory;
                      const allowedDays = getRaceDayOptionsForCategory(nextCategory);
                      const nextRaceDay = allowedDays.includes(ticketForm.raceDay)
                        ? ticketForm.raceDay
                        : (allowedDays[0] || '3-Day Package');
                      setTicketForm({
                        ...ticketForm,
                        category: nextCategory,
                        raceDay: nextRaceDay,
                      });
                    }}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                  >
                    {categories.length > 0 ? (
                      categories.map((c) => (
                        <option key={c.id} value={c.slug}>
                          {c.name}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="grandstand">Grandstand</option>
                        <option value="general_admission">General Admission</option>
                        <option value="vip_hospitality">VIP Hospitality</option>
                        <option value="concert">After-Race Concert</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[#64748B] font-bold">Race Day Option</label>
                    <button
                      type="button"
                      onClick={() => {
                        const targetCat = categories.find((c) => c.slug === ticketForm.category);
                        setIsAddingTicket(false);
                        setActiveTab('categories');
                        if (targetCat) {
                          openEditCategoryModal(targetCat);
                        } else {
                          openAddCategoryModal();
                        }
                      }}
                      className="text-[10px] font-bold text-[#123B67] hover:underline cursor-pointer"
                    >
                      Edit Race Day Options
                    </button>
                  </div>
                  <select
                    value={ticketForm.raceDay}
                    onChange={(e) => setTicketForm({ ...ticketForm, raceDay: e.target.value as RaceDayOption })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                  >
                    {Array.from(
                      new Set([
                        ...getRaceDayOptionsForCategory(ticketForm.category),
                        ...(ticketForm.raceDay ? [ticketForm.raceDay] : []),
                      ])
                    ).map((dayOption) => (
                      <option key={dayOption} value={dayOption}>
                        {dayOption}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Grandstand / Sector</label>
                  <input
                    type="text"
                    required
                    placeholder="Turn 5 Hairpin Covered"
                    value={ticketForm.section}
                    onChange={(e) => setTicketForm({ ...ticketForm, section: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Price ($)</label>
                  <input
                    type="number"
                    required
                    value={ticketForm.price}
                    onChange={(e) => setTicketForm({ ...ticketForm, price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                  {!ticketForm.vatIncluded && ticketForm.price > 0 && (
                    <span className="text-[11px] text-[#15803D] font-medium mt-1 block">
                      VAT Included Price: ${ (ticketForm.price * (1 + (ticketForm.vatRate || 5) / 100)).toFixed(2) } ({ticketForm.vatRate || 5}% VAT excluded)
                    </span>
                  )}
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Fee ($)</label>
                  <input
                    type="number"
                    required
                    value={ticketForm.fee}
                    onChange={(e) => setTicketForm({ ...ticketForm, fee: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Capacity</label>
                  <input
                    type="number"
                    required
                    value={ticketForm.capacity}
                    onChange={(e) => setTicketForm({ ...ticketForm, capacity: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Available Qty</label>
                  <input
                    type="number"
                    required
                    value={ticketForm.availableQuantity}
                    onChange={(e) => {
                      const nextAvail = Math.max(0, Number(e.target.value) || 0);
                      setTicketForm({
                        ...ticketForm,
                        availableQuantity: nextAvail,
                        capacity: Math.max(ticketForm.capacity, nextAvail),
                      });
                    }}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-xl items-center">
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    id="addVatIncluded"
                    checked={ticketForm.vatIncluded ?? true}
                    onChange={(e) => setTicketForm({ ...ticketForm, vatIncluded: e.target.checked })}
                    className="w-4 h-4 rounded border-[#CBD5E1] bg-white accent-[#123B67] cursor-pointer"
                  />
                  <label htmlFor="addVatIncluded" className="font-bold text-[#0B1F3A] cursor-pointer">
                    VAT Included in Price
                  </label>
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">VAT Rate (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={ticketForm.vatRate ?? 5}
                    onChange={(e) => setTicketForm({ ...ticketForm, vatRate: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-[#64748B] font-bold">
                    Ticket Image (Cloudinary){' '}
                    <span className="text-[10px] font-normal text-[#64748B] block sm:inline sm:ml-1">
                      (Recommended: 800 × 600 px · 4:3 Card Format)
                    </span>
                  </label>
                  {cloudinaryReady === false && (
                    <span className="text-[10px] text-amber-700 font-medium">
                      Set CLOUDINARY_* env vars to enable direct upload
                    </span>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold cursor-pointer shrink-0 transition-colors">
                    {uploadingField === 'add_ticket_image' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingField === 'add_ticket_image' ? 'Uploading...' : 'Upload to Cloudinary'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        void handleCloudinaryUpload(file, 'mastrotickets/tickets', 'add_ticket_image', (url) => {
                          setTicketForm((prev) => ({ ...prev, imageUrl: url }));
                        });
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    placeholder="https://res.cloudinary.com/... (auto-filled on upload)"
                    value={ticketForm.imageUrl}
                    onChange={(e) => setTicketForm({ ...ticketForm, imageUrl: e.target.value })}
                    className="flex-1 px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                {uploadError && (
                  <p className="text-[11px] text-red-600 font-medium">{uploadError}</p>
                )}
                {ticketForm.imageUrl && !ticketForm.imageUrl.startsWith('blob:') && (
                  <div className="flex items-center gap-3 p-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg">
                    <img
                      src={ticketForm.imageUrl}
                      alt="Ticket preview"
                      className="w-16 h-12 object-cover rounded border border-[#E2E8F0]"
                    />
                    <div className="text-[11px] text-[#475569] truncate">
                      <div className="font-semibold text-[#0B1F3A]">Cloudinary Asset Linked</div>
                      <div className="truncate max-w-sm">{ticketForm.imageUrl}</div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[#64748B] font-bold mb-1">Features / Inclusions (comma-separated)</label>
                <input
                  type="text"
                  placeholder="Covered Roof, Giant Screen View, F1 Fanzone Access"
                  value={ticketForm.features}
                  onChange={(e) => setTicketForm({ ...ticketForm, features: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[#64748B] font-bold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={ticketForm.description}
                  onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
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
                  Create Ticket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================
          MODAL: EDIT TICKET
         ==================================================== */}
      {editingTicket && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-2xl w-full p-6 text-xs text-[#111827] shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <h3 className="font-sports font-black text-lg text-[#0B1F3A] uppercase">
                Edit Ticket: {editingTicket.name}
              </h3>
              <button onClick={() => setEditingTicket(null)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTicket} className="space-y-4">
              <div>
                <label className="block text-[#64748B] font-bold mb-1">Ticket Name</label>
                <input
                  type="text"
                  required
                  value={editingTicket.name}
                  onChange={(e) => setEditingTicket({ ...editingTicket, name: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Category</label>
                  <select
                    value={editingTicket.category}
                    onChange={(e) => {
                      const nextCategory = e.target.value as TicketCategory;
                      const allowedDays = getRaceDayOptionsForCategory(nextCategory);
                      const nextRaceDay = allowedDays.includes(editingTicket.raceDay)
                        ? editingTicket.raceDay
                        : (allowedDays[0] || editingTicket.raceDay);
                      setEditingTicket({
                        ...editingTicket,
                        category: nextCategory,
                        raceDay: nextRaceDay,
                      });
                    }}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[#64748B] font-bold">Race Day Option</label>
                    <button
                      type="button"
                      onClick={() => {
                        const targetCat = categories.find((c) => c.slug === editingTicket.category);
                        setEditingTicket(null);
                        setActiveTab('categories');
                        if (targetCat) {
                          openEditCategoryModal(targetCat);
                        } else {
                          openAddCategoryModal();
                        }
                      }}
                      className="text-[10px] font-bold text-[#123B67] hover:underline cursor-pointer"
                    >
                      Edit Race Day Options
                    </button>
                  </div>
                  <select
                    value={editingTicket.raceDay}
                    onChange={(e) => setEditingTicket({ ...editingTicket, raceDay: e.target.value as RaceDayOption })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                  >
                    {Array.from(
                      new Set([
                        ...getRaceDayOptionsForCategory(editingTicket.category),
                        ...(editingTicket.raceDay ? [editingTicket.raceDay] : []),
                      ])
                    ).map((dayOption) => (
                      <option key={dayOption} value={dayOption}>
                        {dayOption}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Section / Grandstand</label>
                  <input
                    type="text"
                    required
                    value={editingTicket.section}
                    onChange={(e) => setEditingTicket({ ...editingTicket, section: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Status</label>
                  <select
                    value={editingTicket.status}
                    onChange={(e) => setEditingTicket({ ...editingTicket, status: e.target.value as any })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs cursor-pointer"
                  >
                    <option value="available">Available</option>
                    <option value="low_inventory">Low Inventory</option>
                    <option value="sold_out">Sold Out</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Price ($)</label>
                  <input
                    type="number"
                    required
                    value={editingTicket.price}
                    onChange={(e) => setEditingTicket({ ...editingTicket, price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                  {!editingTicket.vatIncluded && editingTicket.price > 0 && (
                    <span className="text-[11px] text-[#15803D] font-medium mt-1 block">
                      VAT Included Price: ${ (editingTicket.price * (1 + (editingTicket.vatRate || 5) / 100)).toFixed(2) } ({editingTicket.vatRate || 5}% VAT excluded)
                    </span>
                  )}
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Fee ($)</label>
                  <input
                    type="number"
                    required
                    value={editingTicket.fee}
                    onChange={(e) => setEditingTicket({ ...editingTicket, fee: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Available Qty</label>
                  <input
                    type="number"
                    required
                    value={editingTicket.availableQuantity}
                    onChange={(e) => setEditingTicket({ ...editingTicket, availableQuantity: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Total Capacity</label>
                  <input
                    type="number"
                    required
                    value={editingTicket.capacity}
                    onChange={(e) => setEditingTicket({ ...editingTicket, capacity: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-xl items-center">
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    id="editVatIncluded"
                    checked={editingTicket.vatIncluded ?? true}
                    onChange={(e) => setEditingTicket({ ...editingTicket, vatIncluded: e.target.checked })}
                    className="w-4 h-4 rounded border-[#CBD5E1] bg-white accent-[#123B67] cursor-pointer"
                  />
                  <label htmlFor="editVatIncluded" className="font-bold text-[#0B1F3A] cursor-pointer">
                    VAT Included in Price
                  </label>
                </div>
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">VAT Rate (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={editingTicket.vatRate ?? 5}
                    onChange={(e) => setEditingTicket({ ...editingTicket, vatRate: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-[#64748B] font-bold">
                  Ticket Image (Cloudinary){' '}
                  <span className="text-[10px] font-normal text-[#64748B] block sm:inline sm:ml-1">
                    (Recommended: 800 × 600 px · 4:3 Card Format)
                  </span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg font-bold cursor-pointer shrink-0 transition-colors">
                    {uploadingField === 'edit_ticket_image' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingField === 'edit_ticket_image' ? 'Uploading...' : 'Upload to Cloudinary'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        void handleCloudinaryUpload(file, 'mastrotickets/tickets', 'edit_ticket_image', (url) => {
                          setEditingTicket((prev) => {
                            if (!prev) return prev;
                            const updated = { ...prev, imageUrl: url };
                            updateTicket(updated);
                            return updated;
                          });
                        });
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    placeholder="https://res.cloudinary.com/... (auto-filled on upload)"
                    value={editingTicket.imageUrl || ''}
                    onChange={(e) => setEditingTicket({ ...editingTicket, imageUrl: e.target.value })}
                    className="flex-1 px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
                </div>
                {uploadError && (
                  <p className="text-[11px] text-red-600 font-medium">{uploadError}</p>
                )}
                {editingTicket.imageUrl && !editingTicket.imageUrl.startsWith('blob:') && (
                  <div className="flex items-center gap-3 p-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg">
                    <img
                      src={editingTicket.imageUrl}
                      alt="Ticket preview"
                      className="w-16 h-12 object-cover rounded border border-[#E2E8F0]"
                    />
                    <div className="text-[11px] text-[#475569] truncate">
                      <div className="font-semibold text-[#0B1F3A]">Cloudinary Asset Linked</div>
                      <div className="truncate max-w-sm">{editingTicket.imageUrl}</div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[#64748B] font-bold mb-1">Description</label>
                <textarea
                  rows={3}
                  value={editingTicket.description}
                  onChange={(e) => setEditingTicket({ ...editingTicket, description: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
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
                  className="px-6 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer shadow-xs"
                >
                  Save Changes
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
                Add Ticket Category
              </h3>
              <button onClick={() => setIsAddingCategory(false)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCategory} className="space-y-3">
              <div>
                <label className="block text-[#64748B] font-bold mb-1">Category Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Covered Grandstands"
                  value={categoryForm.name}
                  onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#64748B] font-bold mb-1">Slug Identifier</label>
                  <input
                    type="text"
                    placeholder="e.g. grandstand"
                    value={categoryForm.slug}
                    onChange={(e) => setCategoryForm({ ...categoryForm, slug: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                  />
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

              {/* Editable Race Day Options for this Category */}
              <div className="p-3.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-[#0B1F3A] font-bold">
                      Race Day Options for This Category ({categoryForm.raceDayOptions.length})
                    </label>
                    <p className="text-[11px] text-[#64748B]">
                      Edit, add, or remove Race Day Options shown when creating tickets in this category.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCategoryForm({
                        ...categoryForm,
                        raceDayOptions: [...raceDayOptions],
                      })
                    }
                    className="text-[10px] font-bold text-[#123B67] hover:underline cursor-pointer"
                  >
                    Reset List
                  </button>
                </div>

                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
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
                        title="Remove option"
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
                    placeholder="Add new Race Day Option (e.g. 3-Day Package, Friday...)"
                    value={newCategoryRaceDayInput}
                    onChange={(e) => setNewCategoryRaceDayInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const val = newCategoryRaceDayInput.trim();
                        if (!val) return;
                        if (!categoryForm.raceDayOptions.includes(val)) {
                          setCategoryForm({
                            ...categoryForm,
                            raceDayOptions: [...categoryForm.raceDayOptions, val],
                          });
                        }
                        setNewCategoryRaceDayInput('');
                      }
                    }}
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
                <label className="block text-[#64748B] font-bold mb-1">Category Name</label>
                <input
                  type="text"
                  required
                  value={editingCategory.name}
                  onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs"
                />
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

              <div>
                <label className="block text-[#64748B] font-bold mb-1">Badge Color Hex</label>
                <input
                  type="text"
                  value={editingCategory.badgeColor || '#0B1F3A'}
                  onChange={(e) => setEditingCategory({ ...editingCategory, badgeColor: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs font-mono"
                />
              </div>

              {/* Editable Race Day Options for this Category */}
              <div className="p-3.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-[#0B1F3A] font-bold">
                      Race Day Options ({(editingCategory.raceDayOptions || raceDayOptions).length})
                    </label>
                    <p className="text-[11px] text-[#64748B]">
                      Edit, add, or remove Race Day Options available for tickets in this category.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingCategory({
                        ...editingCategory,
                        raceDayOptions: [...DEFAULT_RACE_DAY_OPTIONS],
                      })
                    }
                    className="text-[10px] font-bold text-[#123B67] hover:underline cursor-pointer"
                  >
                    Reset Defaults
                  </button>
                </div>

                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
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
                        title="Remove option"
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
                    placeholder="Add new Race Day Option (e.g. 3-Day Package, Sunday...)"
                    value={editCategoryRaceDayInput}
                    onChange={(e) => setEditCategoryRaceDayInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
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
                      }
                    }}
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
                  placeholder="Important Notice: Abu Dhabi Grand Prix 2026 & Yasalam After-Race Concerts Schedule"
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
                  placeholder="Dear valued attendee, your official Yas Marina Circuit Abu Dhabi Grand Prix & Yasalam After-Race Concert pass is confirmed..."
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
                <h3 className="font-sports font-black text-xl text-[#0B1F3A] uppercase">
                  {selectedEventDetails.name}
                </h3>
                <span className="text-xs text-[#64748B]">{selectedEventDetails.circuit} · {selectedEventDetails.dates}</span>
              </div>
              <button onClick={() => setSelectedEventDetails(null)} className="text-[#64748B] hover:text-[#0B1F3A] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="h-44 rounded-xl overflow-hidden relative border border-[#E2E8F0]">
                <img
                  src={selectedEventDetails.banner}
                  alt={selectedEventDetails.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 p-3 bg-[#F5F7FA] rounded-xl border border-[#E2E8F0] text-center font-mono">
                <div>
                  <span className="text-[10px] text-[#64748B] uppercase block">Round</span>
                  <span className="font-bold text-[#0B1F3A] text-sm">R{selectedEventDetails.round}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[#64748B] uppercase block">Laps</span>
                  <span className="font-bold text-[#0B1F3A] text-sm">{selectedEventDetails.numberOfLaps}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[#64748B] uppercase block">Lap Record</span>
                  <span className="font-bold text-[#123B67] text-xs">{selectedEventDetails.lapRecord.time}</span>
                </div>
              </div>

              <p className="text-xs text-[#64748B] leading-relaxed">
                {selectedEventDetails.description}
              </p>

              {selectedEventDetails.circuitMapSvg && (
                <div className="p-3 bg-[#F5F7FA] rounded-xl border border-[#E2E8F0] space-y-2">
                  <span className="text-[10px] font-bold text-[#0B1F3A] uppercase tracking-wider block">
                    Venue / Circuit Map
                  </span>
                  <div className="bg-white border border-[#E2E8F0] rounded-lg p-2 max-h-56 overflow-hidden flex items-center justify-center">
                    <img
                      src={selectedEventDetails.circuitMapSvg}
                      alt={`${selectedEventDetails.circuit} Venue / Circuit Map`}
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
