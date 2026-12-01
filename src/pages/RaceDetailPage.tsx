import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useStore } from '../services/store';
import { TicketType, EVENT_TYPE_LABELS } from '../types';
import { TicketQuantityModal } from '../components/TicketQuantityModal';
import {
  findBestSeatAllocation,
  formatCustomerSeatAvailabilityHeadline,
  computeTicketSeatSummary,
  hasActiveSeatBlocks,
} from '../services/seatAllocationEngine';
import {
  Calendar,
  MapPin,
  Clock,
  Check,
  Music,
  ArrowRight,
  Ticket,
  RefreshCw,
  AlertCircle,
  ShieldCheck,
  SlidersHorizontal,
  ExternalLink,
  User,
  Sparkles,
  Image as ImageIcon,
  X,
} from 'lucide-react';

interface RaceDetailPageProps {
  slug: string;
  navigate: (path: string) => void;
}

const getQuantityStorageKey = (eventSlug: string) => `mastro_booking_qty_${eventSlug}`;

const readSavedQuantity = (eventSlug: string): number | null => {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const urlQty = parseInt(urlParams.get('qty') || '', 10);
    if (!Number.isNaN(urlQty) && urlQty >= 1) {
      return urlQty;
    }
    const stored = sessionStorage.getItem(getQuantityStorageKey(eventSlug));
    if (stored) {
      const parsed = parseInt(stored, 10);
      if (!Number.isNaN(parsed) && parsed >= 1) {
        return parsed;
      }
    }
  } catch {
    // storage unavailable
  }
  return null;
};

const persistQuantity = (eventSlug: string, qty: number) => {
  try {
    sessionStorage.setItem(getQuantityStorageKey(eventSlug), String(qty));
    const url = new URL(window.location.href);
    url.searchParams.set('qty', String(qty));
    window.history.replaceState({}, '', url.pathname + url.search);
  } catch {
    // ignore history/storage errors
  }
};

export const RaceDetailPage: React.FC<RaceDetailPageProps> = ({ slug, navigate }) => {
  const {
    events,
    tickets,
    ticketPackages,
    concerts,
    formatPrice,
    addAddonToCart,
    refreshLiveInventory,
    reserveAndSelectTicket,
    isInventoryLoading,
    activeReservation,
  } = useStore();

  const event = events.find((e) => e.slug === slug) || events[0];

  // Filter tabs
  const [selectedDayTab, setSelectedDayTab] = useState<string>('all');
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>('all');

  // Smart Quantity Selection state
  const [requestedQuantity, setRequestedQuantity] = useState<number>(() => {
    const saved = readSavedQuantity(slug);
    return saved ?? 1;
  });
  const [hasConfirmedQuantity, setHasConfirmedQuantity] = useState<boolean>(() => {
    return readSavedQuantity(slug) !== null;
  });
  const [isQuantityModalOpen, setIsQuantityModalOpen] = useState<boolean>(() => {
    return readSavedQuantity(slug) === null;
  });

  // Category confirmation step & live stock notifications
  const [confirmingTicket, setConfirmingTicket] = useState<TicketType | null>(null);
  const [isValidatingSelection, setIsValidatingSelection] = useState<boolean>(false);
  const [isReserving, setIsReserving] = useState<boolean>(false);
  const [stockAlert, setStockAlert] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [isVenueMapModalOpen, setIsVenueMapModalOpen] = useState<boolean>(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Reset booking context cleanly when switching to a different event
  useEffect(() => {
    const saved = readSavedQuantity(slug);
    setSelectedDayTab('all');
    setSelectedCategoryTab('all');
    setConfirmingTicket(null);
    setStockAlert(null);

    if (saved !== null) {
      setRequestedQuantity(saved);
      setHasConfirmedQuantity(true);
      setIsQuantityModalOpen(false);
    } else {
      setRequestedQuantity(1);
      setHasConfirmedQuantity(false);
      setIsQuantityModalOpen(true);
    }
  }, [slug]);

  const syncEventInventory = useCallback(async () => {
    if (!event) return [];
    const fresh = await refreshLiveInventory({ eventId: event.id });
    setLastSyncedAt(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
    return fresh;
  }, [event?.id]);

  // Fetch live inventory on event load and whenever session filter changes
  useEffect(() => {
    if (!event) return;
    void syncEventInventory();
  }, [event?.id, selectedDayTab]);

  // Periodic background stock refresh (every 30s) to catch concurrent purchases by other customers
  useEffect(() => {
    if (!event) return;
    const interval = setInterval(() => {
      void syncEventInventory();
    }, 30000);
    return () => clearInterval(interval);
  }, [event?.id, syncEventInventory]);

  const eventTickets = useMemo(
    () =>
      event
        ? tickets
            .filter((t) => t.eventId === event.id)
            .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999))
        : [],
    [tickets, event?.id]
  );

  const eventPackages = useMemo(
    () =>
      event
        ? ticketPackages
            .filter((p) => !p.eventId || p.eventId === event.id)
            .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999))
        : [],
    [ticketPackages, event?.id]
  );

  const eventConcerts = useMemo(
    () => (event ? concerts.filter((c) => c.eventId === event.id) : []),
    [concerts, event?.id]
  );

  // Dynamically derive available sessions from event tickets (works for any event & session structure)
  const sessionTabs = useMemo(() => {
    const knownOrder = [
      'Full Event Pass',
      'Weekend Pass',
      '3-Day Package',
      'Multi-Day Pass',
      'Single-Day Pass',
      'Sunday',
      'Saturday',
      'Friday',
      'Thursday',
    ];
    const present = Array.from(new Set(eventTickets.map((t) => t.raceDay).filter(Boolean)));
    present.sort((a, b) => {
      const ia = knownOrder.indexOf(a);
      const ib = knownOrder.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
    return ['all', ...present];
  }, [eventTickets]);

  // Dynamically derive ticket categories present for this event
  const categoryTabs = useMemo(() => {
    const labels: Record<string, string> = {
      grandstand: 'Grandstand',
      general_admission: 'General Admission',
      vip_hospitality: 'VIP & Hospitality',
      weekend_bundle: 'Multi-Day Bundle',
      concert: 'Concert Pass',
    };
    const present = Array.from(new Set(eventTickets.map((t) => t.category).filter(Boolean)));
    return [
      { id: 'all', label: 'All Categories' },
      ...present.map((cat) => ({
        id: cat,
        label: labels[cat] || cat.replace(/_/g, ' '),
      })),
    ];
  }, [eventTickets]);

  const sessionFilteredTickets = useMemo(
    () =>
      eventTickets.filter((t) => {
        if (selectedDayTab !== 'all' && t.raceDay !== selectedDayTab) return false;
        if (selectedCategoryTab !== 'all' && t.category !== selectedCategoryTab) return false;
        return true;
      }),
    [eventTickets, selectedDayTab, selectedCategoryTab]
  );

  const getMaxAllocatableForTicket = useCallback(
    (t: TicketType): number => {
      if (t.status === 'sold_out') return 0;
      const maxOrder = Math.max(1, t.maxPerOrder || 8);
      if (hasActiveSeatBlocks(t)) {
        const summary = computeTicketSeatSummary(t);
        if (summary.availableSeats <= 0) return 0;
        const allowSplit = t.seatAllocationRules?.allowSplitAcrossBlocks === true;
        const maxFromBlocks = allowSplit ? summary.availableSeats : summary.maxTogetherQuantity;
        return Math.min(maxOrder, maxFromBlocks);
      }
      if (t.availableQuantity <= 0) return 0;
      return Math.min(t.availableQuantity, maxOrder);
    },
    []
  );

  const maxSelectableForEvent = useMemo(() => {
    if (eventTickets.length === 0) return 0;
    return eventTickets.reduce((max, t) => Math.max(max, getMaxAllocatableForTicket(t)), 0);
  }, [eventTickets, getMaxAllocatableForTicket]);

  const maxAvailableInCurrentFilter = useMemo(() => {
    return sessionFilteredTickets.reduce(
      (max, t) => Math.max(max, getMaxAllocatableForTicket(t)),
      0
    );
  }, [sessionFilteredTickets, getMaxAllocatableForTicket]);

  const eligibleTickets = useMemo(() => {
    return sessionFilteredTickets.filter((t) => {
      if (t.status === 'sold_out') return false;
      const check = findBestSeatAllocation(t, requestedQuantity, {
        excludeReservationId: activeReservation?.reservationId,
      });
      return check.canAllocate;
    });
  }, [sessionFilteredTickets, requestedQuantity, activeReservation?.reservationId]);

  // Categories that still have seats in stock, but not enough seats together in one block for requestedQuantity
  const splitRestrictedCategories = useMemo(() => {
    return sessionFilteredTickets.filter((t) => {
      if (t.status === 'sold_out') return false;
      const summary = computeTicketSeatSummary(t);
      if (summary.availableSeats <= 0 || summary.maxTogetherQuantity <= 0) return false;
      const check = findBestSeatAllocation(t, requestedQuantity, {
        excludeReservationId: activeReservation?.reservationId,
      });
      return !check.canAllocate && summary.maxTogetherQuantity < requestedQuantity;
    });
  }, [sessionFilteredTickets, requestedQuantity, activeReservation?.reservationId]);

  useEffect(() => {
    if (!confirmingTicket) return;
    const liveMatch = eventTickets.find((t) => t.id === confirmingTicket.id);
    if (!liveMatch || liveMatch.status === 'sold_out') {
      setConfirmingTicket(null);
      setStockAlert(
        `Inventory changed while you were reviewing "${confirmingTicket.name}". Available options have been refreshed.`
      );
      return;
    }
    const allocCheck = findBestSeatAllocation(liveMatch, requestedQuantity, {
      excludeReservationId: activeReservation?.reservationId,
    });
    if (!allocCheck.canAllocate) {
      setConfirmingTicket(null);
      setStockAlert(
        allocCheck.reason ||
          `Inventory changed while you were reviewing "${confirmingTicket.name}". Available options have been refreshed.`
      );
    } else if (liveMatch.availableQuantity !== confirmingTicket.availableQuantity) {
      setConfirmingTicket(liveMatch);
    }
  }, [eventTickets, confirmingTicket, requestedQuantity, activeReservation?.reservationId]);

  if (!event) {
    return (
      <div className="bg-[#FFFFFF] min-h-[70vh] flex flex-col items-center justify-center px-4 text-center text-[#111827]">
        <Calendar className="w-10 h-10 text-[#123B67] mb-3" />
        <h1 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
          No Event Found
        </h1>
        <p className="text-xs sm:text-sm text-[#64748B] mt-1.5 max-w-md font-sans">
          This event is not currently published. Browse available event listings or add events from the Admin Panel.
        </p>
        <button
          onClick={() => navigate('/events')}
          className="mt-5 px-5 py-2.5 bg-[#123B67] hover:bg-[#1D5288] text-white text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
        >
          Back to Events Directory
        </button>
      </div>
    );
  }

  const handleConfirmQuantity = async (qty: number) => {
    setStockAlert(null);
    setRequestedQuantity(qty);
    setHasConfirmedQuantity(true);
    setIsQuantityModalOpen(false);
    persistQuantity(event.slug, qty);

    const freshList = await syncEventInventory();

    if (confirmingTicket) {
      const freshMatch =
        freshList.find((t) => t.id === confirmingTicket.id) ||
        tickets.find((t) => t.id === confirmingTicket.id);
      const check = freshMatch
        ? findBestSeatAllocation(freshMatch, qty, {
            excludeReservationId: activeReservation?.reservationId,
          })
        : null;
      if (!freshMatch || freshMatch.status === 'sold_out' || !check?.canAllocate) {
        setConfirmingTicket(null);
        setStockAlert(
          check?.reason ||
            `"${confirmingTicket.name}" does not have ${qty} contiguous seats available together. Please pick from the updated available options below.`
        );
      } else {
        setConfirmingTicket(freshMatch);
      }
    }
  };

  const handleSelectCategory = async (ticket: TicketType) => {
    setStockAlert(null);
    setIsValidatingSelection(true);

    try {
      const freshTickets = await syncEventInventory();
      const liveTicket =
        freshTickets.find((t) => t.id === ticket.id) ||
        tickets.find((t) => t.id === ticket.id) ||
        ticket;

      if (requestedQuantity > Math.max(1, liveTicket.maxPerOrder || 8)) {
        setStockAlert(
          `Maximum ${liveTicket.maxPerOrder || 8} tickets per order are allowed for "${liveTicket.name}". Please reduce your ticket quantity.`
        );
        return;
      }

      const allocationCheck = findBestSeatAllocation(liveTicket, requestedQuantity, {
        excludeReservationId: activeReservation?.reservationId,
      });

      if (liveTicket.status === 'sold_out' || !allocationCheck.canAllocate) {
        setStockAlert(
          allocationCheck.reason ||
            `Sorry, "${liveTicket.name}" cannot allocate ${requestedQuantity} ticket(s) together from live inventory. Available categories have been updated.`
        );
        return;
      }

      setConfirmingTicket(liveTicket);
    } finally {
      setIsValidatingSelection(false);
    }
  };

  const handleReserveAndCheckout = async () => {
    if (!confirmingTicket || isReserving) return;
    setIsReserving(true);
    setStockAlert(null);

    try {
      const idempotencyKey = `sel-${event.id}-${confirmingTicket.id}-${requestedQuantity}-${Date.now()}`;
      const res = await reserveAndSelectTicket(
        confirmingTicket,
        event,
        requestedQuantity,
        idempotencyKey
      );

      if (!res.success) {
        await syncEventInventory();
        setConfirmingTicket(null);
        setStockAlert(
          res.error ||
            'Another customer purchased the remaining inventory. Live options have been refreshed.'
        );
        return;
      }

      setConfirmingTicket(null);
      navigate('/checkout');
    } finally {
      setIsReserving(false);
    }
  };

  const handleSessionChange = (day: string) => {
    setSelectedDayTab(day);
    setConfirmingTicket(null);
    setStockAlert(null);
  };

  const detailBanner = event.detailBannerImage || event.banner || '';
  const venueLabel = event.venueName || event.circuit || '';
  const cityLabel = event.city || event.location || '';
  const categoryBadgeLabel =
    event.categoryName ||
    (event.eventType ? EVENT_TYPE_LABELS[event.eventType] : '') ||
    'OFFICIAL LIVE EVENT';

  // Helper to collect dynamic category-specific badges/attributes for a ticket
  const getTicketDynamicSpecs = (ticket: TicketType): Array<{ label: string; value: string }> => {
    const specs: Array<{ label: string; value: string }> = [];

    if (ticket.ticketType) {
      specs.push({ label: 'Ticket Type', value: ticket.ticketType });
    }
    if (ticket.packageName) {
      specs.push({ label: 'Package', value: ticket.packageName });
    }

    if (ticket.motorsportDetails) {
      const m = ticket.motorsportDetails;
      if (m.sessionType) specs.push({ label: 'Session', value: m.sessionType });
      if (m.grandstand) specs.push({ label: 'Grandstand', value: m.grandstand });
      if (m.seatingSection) specs.push({ label: 'Section', value: m.seatingSection });
      if (m.seatInformation) specs.push({ label: 'Seating', value: m.seatInformation });
      if (m.hospitalityAccess) specs.push({ label: 'Hospitality', value: m.hospitalityAccess });
      if (m.paddockAccess) specs.push({ label: 'Paddock', value: m.paddockAccess });
    }

    if (ticket.concertDetails) {
      const c = ticket.concertDetails;
      if (c.artistInfo) specs.push({ label: 'Artist / Performer', value: c.artistInfo });
      if (c.performanceDate) specs.push({ label: 'Performance Date', value: c.performanceDate });
      if (c.performanceTime) specs.push({ label: 'Time', value: c.performanceTime });
      if (c.seatingMode) specs.push({ label: 'Mode', value: c.seatingMode });
      if (c.accessTier) specs.push({ label: 'Access Tier', value: c.accessTier });
      if (c.ageRestrictions) specs.push({ label: 'Age Policy', value: c.ageRestrictions });
    }

    if (ticket.festivalDetails) {
      const f = ticket.festivalDetails;
      if (f.festivalDay) specs.push({ label: 'Festival Day', value: f.festivalDay });
      if (f.passDuration) specs.push({ label: 'Duration', value: f.passDuration });
      if (f.passTier) specs.push({ label: 'Pass Tier', value: f.passTier });
      if (f.campingAccess) specs.push({ label: 'Camping', value: f.campingAccess });
      if (f.fastTrackEntry) specs.push({ label: 'Entry', value: f.fastTrackEntry });
    }

    if (ticket.sportsDetails) {
      const s = ticket.sportsDetails;
      if (s.competition) specs.push({ label: 'Competition', value: s.competition });
      if (s.homeTeam || s.awayTeam) {
        specs.push({
          label: 'Fixture',
          value: [s.homeTeam, s.awayTeam].filter(Boolean).join(' vs '),
        });
      }
      if (s.matchDate) specs.push({ label: 'Match Date', value: s.matchDate });
      if (s.matchTime) specs.push({ label: 'Kickoff / Start', value: s.matchTime });
      if (s.stand) specs.push({ label: 'Stand', value: s.stand });
      if (s.row) {
        specs.push({
          label: 'Row',
          value: `Row ${s.row}`,
        });
      }
      if (s.hospitalityPackage) specs.push({ label: 'Hospitality', value: s.hospitalityPackage });
    }

    if (Array.isArray(ticket.customAttributes)) {
      ticket.customAttributes.forEach((attr) => {
        if (attr?.label && attr?.value) {
          specs.push({ label: attr.label, value: attr.value });
        }
      });
    }

    return specs;
  };

  return (
    <div className="bg-[#FFFFFF] min-h-screen pb-20 text-[#111827]">
      {/* Quantity Selection Modal Dialog */}
      <TicketQuantityModal
        isOpen={isQuantityModalOpen}
        eventName={event.name}
        initialQuantity={requestedQuantity}
        maxSelectable={maxSelectableForEvent}
        hasAnyStock={maxSelectableForEvent > 0}
        isLoadingInventory={isInventoryLoading}
        canClose={hasConfirmedQuantity || maxSelectableForEvent === 0}
        onConfirm={handleConfirmQuantity}
        onClose={() => setIsQuantityModalOpen(false)}
        onRefreshInventory={() => void syncEventInventory()}
      />

      {/* 1. Cinematic Event Detail Banner (strictly independent from homepage hero banners) */}
      <div className="relative aspect-[21/9] min-h-[280px] max-h-[400px] w-full overflow-hidden bg-[#071629] border-b border-[#E2E8F0]">
        {detailBanner ? (
          <img
            src={detailBanner}
            alt={event.name}
            className="w-full h-full object-cover object-center opacity-85"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#071629] via-[#0B1F3A] to-[#123B67]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/40 to-transparent" />

        <div className="absolute bottom-6 left-0 right-0 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-white/95 rounded text-[10px] font-bold text-[#0B1F3A] mb-2 shadow-xs uppercase tracking-wider">
              {event.flag && <span>{event.flag}</span>}
              <span className="text-[#123B67] font-bold">{categoryBadgeLabel}</span>
            </div>
            <h1 className="font-sports font-black text-3xl sm:text-5xl text-white tracking-tight uppercase drop-shadow-xs">
              {event.name}
            </h1>
            {(event.subtitle || event.officialTitle) && (
              <p className="text-xs sm:text-sm text-slate-200 mt-0.5 font-mono tracking-wider">
                {event.subtitle || event.officialTitle}
              </p>
            )}
            <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-slate-200">
              {event.dates && (
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-white" />
                  <span>
                    {event.dates}
                    {event.startTime ? ` · ${event.startTime}` : ''}
                    {event.endTime ? ` - ${event.endTime}` : ''}
                  </span>
                </div>
              )}
              {(venueLabel || cityLabel || event.country) && (
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-white" />
                  <span>{[venueLabel, cityLabel, event.country].filter(Boolean).join(', ')}</span>
                </div>
              )}
              {event.timezone && (
                <div className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-300" />
                  <span>Timezone: {event.timezone}</span>
                </div>
              )}
              {event.organizer && (
                <div className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-slate-300" />
                  <span>Organizer: {event.organizer}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Main Content Area (Smart Filtered Tickets & Event Details) */}
          <div className="lg:col-span-8 space-y-6">
            {/* Active Quantity Filter Control Bar */}
            <div className="bg-[#0B1F3A] text-white rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-lg bg-[#123B67] border border-white/15 flex items-center justify-center shrink-0">
                  <Ticket className="w-5 h-5 text-sky-300" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-sky-300 block">
                    Live Availability Filter Active
                  </span>
                  <div className="font-sports font-bold text-lg sm:text-xl uppercase tracking-wide">
                    Showing Options for{' '}
                    <span className="font-mono text-white tabular-nums">{requestedQuantity}</span>{' '}
                    {requestedQuantity === 1 ? 'Ticket' : 'Tickets'}
                  </div>
                  <p className="text-[11px] text-slate-300 font-sans">
                    Categories with fewer than {requestedQuantity}{' '}
                    {requestedQuantity === 1 ? 'ticket' : 'tickets'} remaining are automatically hidden.
                    {lastSyncedAt && (
                      <span className="ml-1.5 text-slate-400 font-mono">
                        · Updated {lastSyncedAt}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void syncEventInventory()}
                  disabled={isInventoryLoading}
                  className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  title="Refresh live ticket inventory"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isInventoryLoading ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsQuantityModalOpen(true)}
                  className="px-4 py-2 bg-white hover:bg-slate-100 text-[#0B1F3A] text-xs font-bold uppercase tracking-wider rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Change Quantity</span>
                </button>
              </div>
            </div>

            {/* Live Stock Alert Banner */}
            {stockAlert && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start justify-between gap-3 text-xs text-red-800">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-[#991B1B] uppercase tracking-wide text-[11px]">
                      Live Inventory Updated
                    </p>
                    <p className="mt-0.5 font-sans leading-relaxed">{stockAlert}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStockAlert(null)}
                  className="text-red-700 hover:text-red-900 p-1 cursor-pointer shrink-0"
                  aria-label="Dismiss stock alert"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Session & Category Filter Toolbar */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3 shadow-xs">
              <div>
                <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider block mb-1.5">
                  Filter by Day / Session / Pass Type:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {sessionTabs.map((day) => (
                    <button
                      key={day}
                      type="button"
                      onClick={() => handleSessionChange(day)}
                      className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
                        selectedDayTab === day
                          ? 'bg-[#0B1F3A] text-white shadow-xs'
                          : 'bg-[#F5F7FA] border border-[#E2E8F0] text-[#111827] hover:bg-[#E2E8F0]'
                      }`}
                    >
                      {day === 'all' ? 'All Sessions & Passes' : day}
                    </button>
                  ))}
                </div>
              </div>

              {categoryTabs.length > 2 && (
                <div className="pt-2.5 border-t border-[#E2E8F0]">
                  <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider block mb-1.5">
                    Ticket Category:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {categoryTabs.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategoryTab(cat.id)}
                        className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer capitalize ${
                          selectedCategoryTab === cat.id
                            ? 'bg-[#123B67] text-white shadow-xs'
                            : 'bg-[#F5F7FA] border border-[#E2E8F0] text-[#111827] hover:bg-[#E2E8F0]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Eligible Ticket Categories List */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                <span>
                  Available Tickets ({eligibleTickets.length}) for{' '}
                  <strong className="text-[#0B1F3A] font-mono tabular-nums">
                    {requestedQuantity}
                  </strong>{' '}
                  {requestedQuantity === 1 ? 'ticket' : 'tickets'}
                </span>
                <span className="text-[11px]">
                  Verified real-time stock · Prices shown in USD ($)
                </span>
              </div>

              {eligibleTickets.length === 0 ? (
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center shadow-xs space-y-4">
                  <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 text-[#B45309] flex items-center justify-center mx-auto">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <div className="space-y-1 max-w-md mx-auto">
                    <h3 className="font-sports font-bold text-xl text-[#0B1F3A] uppercase tracking-wide">
                      No Categories Have {requestedQuantity}{' '}
                      {requestedQuantity === 1 ? 'Seat' : 'Seats'} Available Together
                    </h3>
                    <p className="text-xs text-[#64748B] font-sans leading-relaxed">
                      {maxAvailableInCurrentFilter > 0 ? (
                        <>
                          The maximum available together in a single booking for this filter is{' '}
                          <strong className="text-[#0B1F3A] font-mono">
                            {maxAvailableInCurrentFilter}
                          </strong>{' '}
                          {maxAvailableInCurrentFilter === 1 ? 'seat' : 'seats'}. Lower your
                          quantity to see eligible categories seated together.
                        </>
                      ) : maxSelectableForEvent > 0 ? (
                        <>
                          No tickets match your current session/category filter, but up to{' '}
                          <strong className="text-[#0B1F3A] font-mono">
                            {maxSelectableForEvent}
                          </strong>{' '}
                          seat(s) together are available in other sessions for this event.
                        </>
                      ) : (
                        <>
                          All ticket categories for this event are currently sold out or held in
                          active checkouts. Refresh live stock to check for released holds.
                        </>
                      )}
                    </p>
                  </div>

                  {splitRestrictedCategories.length > 0 && (
                    <div className="max-w-lg mx-auto bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5 text-left space-y-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#123B67] block">
                        Available Seated-Together Combinations
                      </span>
                      <div className="space-y-1.5">
                        {splitRestrictedCategories.map((cat) => {
                          const info = formatCustomerSeatAvailabilityHeadline(
                            cat,
                            cat.availableQuantity
                          );
                          const summary = computeTicketSeatSummary(cat);
                          return (
                            <div
                              key={cat.id}
                              className="flex items-center justify-between gap-2 text-xs bg-white border border-[#E2E8F0] rounded-lg px-3 py-2"
                            >
                              <div>
                                <div className="font-bold text-[#0B1F3A]">{cat.name}</div>
                                <div className="text-[11px] text-[#15803D] font-medium">
                                  {info.headline}
                                </div>
                              </div>
                              {summary.maxTogetherQuantity > 0 && (
                                <button
                                  type="button"
                                  onClick={() => void handleConfirmQuantity(summary.maxTogetherQuantity)}
                                  className="px-2.5 py-1.5 bg-[#123B67] hover:bg-[#1D5288] text-white text-[11px] font-semibold rounded transition-colors cursor-pointer shrink-0"
                                >
                                  Select {summary.maxTogetherQuantity}{' '}
                                  {summary.maxTogetherQuantity === 1 ? 'Seat' : 'Seats'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    {maxSelectableForEvent > 0 && (
                      <button
                        type="button"
                        onClick={() => setIsQuantityModalOpen(true)}
                        className="px-4 py-2.5 bg-[#123B67] hover:bg-[#1D5288] text-white text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
                      >
                        Adjust Ticket Quantity
                      </button>
                    )}
                    {(selectedDayTab !== 'all' || selectedCategoryTab !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDayTab('all');
                          setSelectedCategoryTab('all');
                        }}
                        className="px-4 py-2.5 bg-[#F5F7FA] hover:bg-[#E2E8F0] border border-[#CBD5E1] text-[#0B1F3A] text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
                      >
                        View All Sessions & Categories
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void syncEventInventory()}
                      className="px-4 py-2.5 bg-white hover:bg-[#F5F7FA] border border-[#E2E8F0] text-[#475569] text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isInventoryLoading ? 'animate-spin' : ''}`} />
                      <span>Refresh Availability</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {eligibleTickets.map((ticket) => {
                    const totalForRequested = ticket.price * requestedQuantity;
                    // STRICT MEDIA INDEPENDENCE: Only render ticket's own coverImage/imageUrl/packageImage, never inherit event.banner!
                    const ticketCoverSrc =
                      ticket.coverImage || ticket.imageUrl || ticket.packageImage || '';
                    const seatSummary = computeTicketSeatSummary(ticket);
                    const seatAvailInfo = formatCustomerSeatAvailabilityHeadline(
                      ticket,
                      requestedQuantity
                    );
                    const isLowStock = seatSummary.availableSeats <= 10;
                    const dynamicSpecs = getTicketDynamicSpecs(ticket);
                    const vatExcluded =
                      ticket.vatIncluded === false && Number(ticket.vatRate || 0) > 0;
                    const vatRate = Number(ticket.vatRate || 0);
                    const unitPriceWithVat = vatExcluded
                      ? Number((ticket.price * (1 + vatRate / 100)).toFixed(2))
                      : ticket.price;

                    return (
                      <div
                        key={ticket.id}
                        className="bg-white border border-[#E2E8F0] hover:border-[#123B67]/50 rounded-xl overflow-hidden shadow-xs transition-all flex flex-col md:flex-row"
                      >
                        {/* Ticket Independent Cover Image (Clean styled placeholder if none uploaded) */}
                        <div className="md:w-52 lg:w-56 shrink-0 bg-[#0B1F3A] relative overflow-hidden aspect-[16/10] md:aspect-auto">
                          {ticketCoverSrc ? (
                            <img
                              src={ticketCoverSrc}
                              alt={ticket.name}
                              className="w-full h-full object-cover object-center"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-full h-full min-h-[160px] flex flex-col items-center justify-center bg-gradient-to-br from-[#071629] via-[#0B1F3A] to-[#123B67] text-white p-4 text-center">
                              <Ticket className="w-7 h-7 text-sky-300 mb-1.5" />
                              <span className="font-sports text-sm uppercase tracking-wider font-bold">
                                {ticket.ticketType || ticket.raceDay}
                              </span>
                              <span className="text-[10px] text-slate-300 mt-0.5">
                                {ticket.section}
                              </span>
                            </div>
                          )}
                          <div className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-[#0B1F3A]/90 text-white text-[10px] font-bold uppercase tracking-wider rounded">
                            {ticket.raceDay}
                          </div>
                        </div>

                        {/* Middle: Ticket Info, Dynamic Category Fields, Features & Benefits */}
                        <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-bold text-[#123B67] uppercase tracking-wider">
                                {ticket.category.replace(/_/g, ' ')}
                              </span>
                              {ticket.ticketType && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className="text-[11px] font-semibold text-[#0B1F3A] uppercase">
                                    {ticket.ticketType}
                                  </span>
                                </>
                              )}
                              <span className="text-slate-300">·</span>
                              <span
                                className={`text-xs font-mono font-bold tabular-nums ${
                                  isLowStock ? 'text-[#B45309]' : 'text-[#15803D]'
                                }`}
                              >
                                {seatAvailInfo.headline}
                              </span>
                            </div>

                            <h3 className="font-sports font-bold text-xl text-[#0B1F3A] uppercase tracking-wide leading-snug">
                              {ticket.name}
                            </h3>

                            {/* Customer-Facing Seated-Together Availability Banner (Never Exposes Seat Numbers) */}
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-[#15803D] text-[11px] font-semibold">
                                <Check className="w-3 h-3 shrink-0" />
                                <span>{seatAvailInfo.headline}</span>
                              </span>
                              {seatAvailInfo.togetherBadges.map((badge, bIdx) => (
                                <span
                                  key={bIdx}
                                  className="inline-flex items-center px-2 py-0.5 rounded bg-[#F5F7FA] border border-[#E2E8F0] text-[#0B1F3A] text-[10px] font-mono font-semibold"
                                >
                                  {badge}
                                </span>
                              ))}
                            </div>

                            {ticket.shortDescription && (
                              <p className="text-xs font-medium text-[#111827] font-sans">
                                {ticket.shortDescription}
                              </p>
                            )}

                            <p className="text-xs text-[#64748B] flex items-start gap-1.5 font-sans">
                              <MapPin className="w-3.5 h-3.5 text-[#123B67] shrink-0 mt-0.5" />
                              <span>
                                <strong className="text-[#111827] font-medium">
                                  {ticket.section}
                                </strong>
                                {ticket.description ? ` — ${ticket.description}` : ''}
                              </span>
                            </p>

                            {/* Dynamic Category-Specific Metadata Grid */}
                            {dynamicSpecs.length > 0 && (
                              <div className="pt-1.5 grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {dynamicSpecs.map((spec, idx) => (
                                  <div
                                    key={idx}
                                    className="bg-[#F8FAFC] border border-[#E2E8F0] rounded px-2.5 py-1.5 text-[11px]"
                                  >
                                    <span className="text-[9px] font-bold uppercase tracking-wider text-[#64748B] block">
                                      {spec.label}
                                    </span>
                                    <span className="font-semibold text-[#0B1F3A] truncate block">
                                      {spec.value}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Ticket Features List */}
                            {ticket.features && ticket.features.length > 0 && (
                              <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                                {ticket.features.map((f, i) => (
                                  <div
                                    key={i}
                                    className="flex items-center gap-1 text-[11px] text-[#475569]"
                                  >
                                    <Check className="w-3 h-3 text-[#15803D] shrink-0" />
                                    <span>{f}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Ticket Benefits List */}
                            {ticket.benefits && ticket.benefits.length > 0 && (
                              <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                                {ticket.benefits.map((b, i) => (
                                  <div
                                    key={i}
                                    className="flex items-center gap-1 text-[11px] text-[#123B67] font-medium"
                                  >
                                    <Sparkles className="w-3 h-3 text-[#123B67] shrink-0" />
                                    <span>{b}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Access Info / Entry Conditions */}
                            {(ticket.accessInfo || ticket.entryConditions) && (
                              <div className="pt-1 text-[11px] text-[#64748B] space-y-0.5">
                                {ticket.accessInfo && (
                                  <p>
                                    <strong className="text-[#0B1F3A]">Access:</strong>{' '}
                                    {ticket.accessInfo}
                                  </p>
                                )}
                                {ticket.entryConditions && (
                                  <p>
                                    <strong className="text-[#0B1F3A]">Entry Conditions:</strong>{' '}
                                    {ticket.entryConditions}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Right: Unit Price, VAT Info, Quantity Selected, Calculated Total & Select CTA */}
                        <div className="p-5 md:w-64 shrink-0 bg-[#F8FAFC] border-t md:border-t-0 md:border-l border-[#E2E8F0] flex flex-col justify-between gap-4">
                          <div className="space-y-2">
                            <div className="flex items-baseline justify-between md:block md:text-right">
                              <span className="text-[10px] text-[#64748B] uppercase tracking-wider font-semibold block">
                                Price per ticket
                              </span>
                              <span className="font-mono font-bold text-base text-[#111827] tabular-nums">
                                {formatPrice(ticket.price)}
                              </span>
                              {vatExcluded ? (
                                <span className="block text-[10px] text-[#B45309] font-mono">
                                  +{vatRate}% VAT ({formatPrice(unitPriceWithVat)} incl. VAT)
                                </span>
                              ) : (
                                <span className="block text-[10px] text-[#15803D] font-sans">
                                  VAT Included
                                </span>
                              )}
                            </div>

                            <div className="pt-2 border-t border-[#E2E8F0] space-y-1 text-xs md:text-right">
                              <div className="flex items-center justify-between md:justify-end md:gap-2 text-[#475569]">
                                <span>Quantity selected:</span>
                                <strong className="font-mono font-bold text-[#0B1F3A] tabular-nums">
                                  {requestedQuantity}
                                </strong>
                              </div>
                              <div className="flex items-baseline justify-between md:justify-end md:gap-2 pt-0.5">
                                <span className="font-semibold text-[#0B1F3A] uppercase text-[11px] tracking-wider">
                                  Total:
                                </span>
                                <span className="font-mono font-black text-xl text-[#0B1F3A] tabular-nums">
                                  {formatPrice(
                                    vatExcluded
                                      ? unitPriceWithVat * requestedQuantity
                                      : totalForRequested
                                  )}
                                </span>
                              </div>
                              <p className="text-[10px] text-[#64748B] font-mono">
                                {requestedQuantity} ×{' '}
                                {formatPrice(vatExcluded ? unitPriceWithVat : ticket.price)}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isValidatingSelection}
                            onClick={() => void handleSelectCategory(ticket)}
                            className="w-full py-2.5 px-4 bg-[#123B67] hover:bg-[#1D5288] text-white text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
                          >
                            <span>
                              {isValidatingSelection ? 'Verifying Seats...' : 'Select Ticket'}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Configurable Ticket Packages Showcase (if configured for this event) */}
            {eventPackages.length > 0 && (
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs space-y-4">
                <div>
                  <div className="text-[10px] font-bold text-[#123B67] uppercase tracking-wider">
                    OFFICIAL HOSPITALITY & TIER PACKAGES
                  </div>
                  <h3 className="font-sports font-bold text-xl text-[#0B1F3A] uppercase tracking-wide">
                    Available Ticket Packages
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {eventPackages.map((pkg) => (
                    <div
                      key={pkg.id}
                      className="border border-[#E2E8F0] rounded-xl overflow-hidden bg-[#F8FAFC] flex flex-col justify-between"
                    >
                      {pkg.imageUrl && (
                        <div className="aspect-[16/9] w-full bg-[#0B1F3A] overflow-hidden">
                          <img
                            src={pkg.imageUrl}
                            alt={pkg.name}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      )}
                      <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-sports font-bold text-lg text-[#0B1F3A] uppercase">
                              {pkg.name}
                            </h4>
                            <span className="font-mono font-bold text-sm text-[#123B67]">
                              {formatPrice(pkg.price)}
                            </span>
                          </div>
                          {pkg.description && (
                            <p className="text-xs text-[#64748B] font-sans">{pkg.description}</p>
                          )}
                          {pkg.features && pkg.features.length > 0 && (
                            <div className="pt-1 space-y-1">
                              {pkg.features.map((feat, i) => (
                                <div
                                  key={i}
                                  className="flex items-center gap-1.5 text-[11px] text-[#475569]"
                                >
                                  <Check className="w-3 h-3 text-[#15803D] shrink-0" />
                                  <span>{feat}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Concerts & Upgrades Add-on Bar */}
            {eventConcerts.length > 0 && (
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#163A63] uppercase mb-1">
                  <Music className="w-3.5 h-3.5" />
                  <span>Live Performance Add-Ons</span>
                </div>
                <h3 className="font-sports font-bold text-xl text-[#0B1F3A] uppercase tracking-wide mb-3">
                  Enhance Your Experience with Concert Passes
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {eventConcerts.map((c) => (
                    <div
                      key={c.id}
                      className="bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg p-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <h4 className="text-xs font-bold text-[#111827] uppercase">{c.name}</h4>
                        <p className="text-[11px] text-[#64748B]">{c.date}</p>
                        <p className="text-xs font-mono font-bold text-[#111827] mt-0.5">
                          {formatPrice(c.price)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          addAddonToCart(c, event);
                          navigate('/cart');
                        }}
                        className="px-3 py-1.5 bg-[#123B67] hover:bg-[#1D5288] text-white text-xs font-semibold uppercase rounded transition-colors cursor-pointer shadow-xs"
                      >
                        Add to Order
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Event Description & Overview Section (only rendered when description or shortDescription exists) */}
            {(event.shortDescription || event.description) && (
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 shadow-xs space-y-3">
                <div className="text-[10px] font-bold text-[#123B67] uppercase tracking-wider">
                  ABOUT THIS EVENT
                </div>
                <h3 className="font-sports font-bold text-2xl text-[#0B1F3A] uppercase tracking-wide">
                  {event.name} — Event Overview
                </h3>
                {event.shortDescription && (
                  <p className="text-sm font-semibold text-[#111827] font-sans leading-relaxed">
                    {event.shortDescription}
                  </p>
                )}
                {event.description && (
                  <p className="text-xs sm:text-sm text-[#475569] font-sans leading-relaxed whitespace-pre-line">
                    {event.description}
                  </p>
                )}
              </div>
            )}


            {/* Event Gallery Section (only rendered when galleryImages exist) */}
            {Array.isArray(event.galleryImages) && event.galleryImages.filter(Boolean).length > 0 && (
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#123B67]" />
                  <h3 className="font-sports font-bold text-xl text-[#0B1F3A] uppercase tracking-wide">
                    Event Photo Gallery
                  </h3>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {event.galleryImages.filter(Boolean).map((imgUrl, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setLightboxImage(imgUrl)}
                      className="aspect-[16/10] rounded-lg overflow-hidden border border-[#E2E8F0] bg-[#0B1F3A] group cursor-pointer"
                    >
                      <img
                        src={imgUrl}
                        alt={`${event.name} gallery ${idx + 1}`}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        referrerPolicy="no-referrer"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Sidebar: Protected Live Booking, Location & Venue Details, Venue Map & Concierge */}
          <div className="lg:col-span-4 space-y-4">
            {/* Booking Steps Guide */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
              <h3 className="font-sports font-bold text-base text-[#0B1F3A] uppercase tracking-wider mb-3 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#15803D]" />
                <span>Protected Live Booking</span>
              </h3>
              <ol className="space-y-2.5 text-xs text-[#475569] font-sans">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#0B1F3A] text-white font-mono font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    <strong className="text-[#111827]">
                      Quantity Selected ({requestedQuantity})
                    </strong>{' '}
                    — Only categories with live stock are displayed.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#123B67] text-white font-mono font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    <strong className="text-[#111827]">Confirm Details & Hold</strong> — Stock is
                    atomically locked for 10 minutes upon confirmation.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#E2E8F0] text-[#0B1F3A] font-mono font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    <strong className="text-[#111827]">Verified Checkout</strong> — Instant
                    confirmation & Mobile Ticket Transfer email.
                  </span>
                </li>
              </ol>
            </div>

            {/* Venue & Location Information Card */}
            {(venueLabel || cityLabel || event.country || event.fullAddress || event.googleMapsUrl) && (
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs space-y-2.5 text-xs">
                <div className="flex items-center gap-2 font-bold text-[#0B1F3A] uppercase">
                  <MapPin className="w-4 h-4 text-[#123B67]" />
                  <span>Venue & Location</span>
                </div>
                {venueLabel && (
                  <div className="font-bold text-sm text-[#111827]">{venueLabel}</div>
                )}
                {(cityLabel || event.country) && (
                  <div className="text-[#475569]">
                    {[cityLabel, event.country].filter(Boolean).join(', ')}
                  </div>
                )}
                {event.fullAddress && (
                  <div className="text-[#64748B] leading-relaxed">{event.fullAddress}</div>
                )}
                {event.googleMapsUrl && (
                  <a
                    href={event.googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[#123B67] hover:underline font-semibold pt-1"
                  >
                    <span>Open in Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}

            {/* Venue / Seating Map Box */}
            {event.circuitMapSvg && (
              <div
                onClick={() => setIsVenueMapModalOpen(true)}
                className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs text-[#111827] cursor-pointer group"
                title="Click to enlarge Venue Map"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#0B1F3A] uppercase mb-3">
                  <span className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#123B67]" />
                    Venue / Seating Map
                  </span>
                  <span className="text-[#123B67] group-hover:underline text-xs">Enlarge →</span>
                </div>
                <div className="h-44 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0] overflow-hidden flex items-center justify-center p-2">
                  <img
                    src={event.circuitMapSvg}
                    alt={`${venueLabel || event.name} Venue Map`}
                    className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-200"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>
            )}

            {/* Concierge Support Box */}
            <div className="bg-[#F5F7FA] border border-[#E2E8F0] rounded-xl p-5 text-center shadow-xs">
              <h4 className="font-sports font-bold text-base text-[#0B1F3A] uppercase tracking-wide mb-1">
                Need Assistance with Bookings?
              </h4>
              <p className="text-xs text-[#64748B] mb-3.5 font-sans">
                Our MastroTickets concierge desk is available to assist with group allocations, VIP hospitality packages, and mobile ticket transfers.
              </p>
              <button
                type="button"
                onClick={() => navigate('/help')}
                className="w-full py-2 bg-[#123B67] hover:bg-[#1D5288] text-white font-semibold text-xs uppercase tracking-wider rounded transition-colors cursor-pointer shadow-xs"
              >
                Contact Concierge Desk
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Confirm Ticket Details Modal Step (before Checkout) */}
      {confirmingTicket && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#071629]/75 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-ticket-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isReserving) {
              setConfirmingTicket(null);
            }
          }}
        >
          <div className="w-full max-w-lg bg-white border border-[#E2E8F0] rounded-xl shadow-2xl overflow-hidden text-[#111827]">
            <div className="bg-[#0B1F3A] px-6 py-4 text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-sky-300 block">
                  Step 2 · Confirm Ticket Details
                </span>
                <h2
                  id="confirm-ticket-title"
                  className="font-sports font-black text-2xl uppercase tracking-tight"
                >
                  Confirm Your Selection
                </h2>
              </div>
              <button
                type="button"
                disabled={isReserving}
                onClick={() => setConfirmingTicket(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40"
                aria-label="Close confirmation dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Ticket visual summary (strictly uses ticket's own image or styled badge) */}
              <div className="flex gap-4 items-start bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5">
                <div className="w-24 h-20 rounded-lg overflow-hidden bg-[#0B1F3A] shrink-0 flex items-center justify-center">
                  {confirmingTicket.coverImage ||
                  confirmingTicket.imageUrl ||
                  confirmingTicket.packageImage ? (
                    <img
                      src={
                        confirmingTicket.coverImage ||
                        confirmingTicket.imageUrl ||
                        confirmingTicket.packageImage
                      }
                      alt={confirmingTicket.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <Ticket className="w-7 h-7 text-sky-300" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#123B67]">
                    {event.name} · {confirmingTicket.raceDay}
                  </div>
                  <h3 className="font-sports font-bold text-lg text-[#0B1F3A] uppercase leading-tight mt-0.5">
                    {confirmingTicket.name}
                  </h3>
                  <p className="text-xs text-[#64748B] mt-0.5 truncate">
                    {confirmingTicket.section}
                  </p>
                  <p className="text-[11px] font-mono font-semibold text-[#15803D] mt-1">
                    {formatCustomerSeatAvailabilityHeadline(confirmingTicket, requestedQuantity).headline}
                  </p>
                </div>
              </div>

              {/* Price & Quantity Breakdown */}
              {(() => {
                const isVatExcl =
                  confirmingTicket.vatIncluded === false &&
                  Number(confirmingTicket.vatRate || 0) > 0;
                const vatRate = Number(confirmingTicket.vatRate || 0);
                const subtotal = confirmingTicket.price * requestedQuantity;
                const vatAmount = isVatExcl
                  ? Number(((subtotal * vatRate) / 100).toFixed(2))
                  : 0;
                const finalTotal = Number((subtotal + vatAmount).toFixed(2));

                return (
                  <div className="border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0] text-xs">
                    <div className="px-4 py-3 flex items-center justify-between">
                      <span className="text-[#64748B]">Ticket Price</span>
                      <span className="font-mono font-semibold text-[#111827] tabular-nums">
                        {formatPrice(confirmingTicket.price)} each
                      </span>
                    </div>
                    <div className="px-4 py-3 flex items-center justify-between">
                      <span className="text-[#64748B]">Quantity Selected</span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-bold text-[#0B1F3A] tabular-nums">
                          {requestedQuantity} {requestedQuantity === 1 ? 'ticket' : 'tickets'}
                        </span>
                        <button
                          type="button"
                          disabled={isReserving}
                          onClick={() => {
                            setIsQuantityModalOpen(true);
                          }}
                          className="text-[11px] font-semibold text-[#123B67] hover:underline cursor-pointer"
                        >
                          Change
                        </button>
                      </div>
                    </div>
                    <div className="px-4 py-3 flex items-center justify-between">
                      <span className="text-[#64748B]">
                        Tickets Subtotal ({requestedQuantity} × {formatPrice(confirmingTicket.price)})
                      </span>
                      <span className="font-mono font-bold text-[#111827] tabular-nums">
                        {formatPrice(subtotal)}
                      </span>
                    </div>
                    {isVatExcl && (
                      <div className="px-4 py-3 flex items-center justify-between">
                        <span className="text-[#64748B]">VAT ({vatRate}%)</span>
                        <span className="font-mono font-semibold text-[#111827] tabular-nums">
                          {formatPrice(vatAmount)}
                        </span>
                      </div>
                    )}
                    <div className="px-4 py-3.5 bg-[#F5F7FA] flex items-baseline justify-between">
                      <span className="font-sports font-bold text-sm text-[#0B1F3A] uppercase tracking-wide">
                        Total ({isVatExcl ? `incl. ${vatRate}% VAT` : 'VAT Included'})
                      </span>
                      <span className="font-mono font-black text-xl text-[#0B1F3A] tabular-nums">
                        {formatPrice(finalTotal)}
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-start gap-2 text-[11px] text-[#475569] bg-emerald-50/70 border border-emerald-200 rounded-lg p-3">
                <ShieldCheck className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                <span>
                  Continuing will atomically reserve{' '}
                  <strong>
                    {requestedQuantity} {requestedQuantity === 1 ? 'ticket' : 'tickets'}
                  </strong>{' '}
                  exclusively for you for 10 minutes while you complete checkout.
                </span>
              </div>

              {/* Confirm Actions */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={isReserving}
                  onClick={() => setConfirmingTicket(null)}
                  className="px-4 py-3 border border-[#CBD5E1] bg-white hover:bg-[#F5F7FA] text-[#475569] text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={isReserving}
                  onClick={() => void handleReserveAndCheckout()}
                  className="flex-1 py-3 px-5 bg-[#123B67] hover:bg-[#1D5288] text-white text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {isReserving ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Reserving Live Inventory...</span>
                    </>
                  ) : (
                    <>
                      <span>Reserve & Continue to Checkout</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Venue / Circuit Map Lightbox Modal */}
      {isVenueMapModalOpen && event.circuitMapSvg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#071629]/80 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setIsVenueMapModalOpen(false);
            }
          }}
        >
          <div className="w-full max-w-4xl bg-white border border-[#E2E8F0] rounded-2xl shadow-2xl overflow-hidden text-[#111827] max-h-[90vh] flex flex-col">
            <div className="bg-[#0B1F3A] px-6 py-4 text-white flex items-center justify-between shrink-0">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-sky-300 block">
                  {venueLabel} · {cityLabel}
                </span>
                <h2 className="font-sports font-black text-xl sm:text-2xl uppercase tracking-tight">
                  Venue / Seating Map
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsVenueMapModalOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Close Venue Map"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 bg-[#F8FAFC] overflow-auto flex-1 flex items-center justify-center">
              <img
                src={event.circuitMapSvg}
                alt={`${venueLabel} Venue Map`}
                className="max-h-[72vh] w-auto object-contain rounded-lg border border-[#E2E8F0] bg-white p-2 shadow-xs"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        </div>
      )}

      {/* Gallery Image Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#071629]/85 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
        >
          <div className="relative max-w-4xl max-h-[85vh]">
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute -top-10 right-0 p-2 text-white hover:text-slate-300 cursor-pointer"
              aria-label="Close Gallery Image"
            >
              <X className="w-6 h-6" />
            </button>
            <img
              src={lightboxImage}
              alt="Event gallery preview"
              className="max-h-[82vh] w-auto object-contain rounded-xl border border-white/20 shadow-2xl"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      )}
    </div>
  );
};

