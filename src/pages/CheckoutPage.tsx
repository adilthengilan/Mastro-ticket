import React, { useState, useEffect, useRef } from 'react';
import { useStore } from '../services/store';
import { releaseReservationTransaction } from '../services/firestoreRepository';
import {
  ShieldCheck,
  CreditCard,
  Lock,
  AlertCircle,
  Clock,
  RefreshCw,
} from 'lucide-react';

interface CheckoutPageProps {
  navigate: (path: string) => void;
  onOrderCompleted: (orderId: string) => void;
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({ navigate, onOrderCompleted }) => {
  const {
    cart,
    tickets,
    formatPrice,
    appliedDiscount,
    initiateStripeCheckoutSession,
    cancelStripeCheckoutSession,
    currentUser,
    isAuthenticated,
    reservationTimeRemaining,
    activeReservation,
    reservationExpiredNotice,
    clearReservationExpiredNotice,
    reserveItemsForCart,
    refreshLiveInventory,
  } = useStore();

  const subtotal = cart.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);
  const serviceFees = 0;

  const getItemVatInfo = (item: (typeof cart)[number]) => {
    if (item.isAddon) return { vatExcluded: false, vatRate: 0, vatAmount: 0 };
    const liveTicket = tickets.find((t) => t.id === item.ticketTypeId);
    const vatIncluded =
      item.vatIncluded !== undefined ? item.vatIncluded : liveTicket?.vatIncluded !== false;
    const vatRate =
      item.vatRate !== undefined ? Number(item.vatRate) : Number(liveTicket?.vatRate ?? 5);
    const vatExcluded = vatIncluded === false && vatRate > 0;
    const vatAmount = vatExcluded
      ? Number(((item.unitPrice * item.quantity * vatRate) / 100).toFixed(2))
      : 0;
    return { vatExcluded, vatRate, vatAmount };
  };

  const tax = Number(
    cart.reduce((acc, item) => acc + getItemVatInfo(item).vatAmount, 0).toFixed(2)
  );

  let discountAmount = 0;
  if (appliedDiscount) {
    if (appliedDiscount.discountPercent) {
      discountAmount = Number(((subtotal * appliedDiscount.discountPercent) / 100).toFixed(2));
    } else if (appliedDiscount.discountAmount) {
      discountAmount = appliedDiscount.discountAmount;
    }
  }
  const grandTotal = Number(Math.max(0, subtotal + serviceFees + tax - discountAmount).toFixed(2));

  // Form State
  const [customerName, setCustomerName] = useState(
    currentUser.displayName && currentUser.displayName !== 'Guest Customer' ? currentUser.displayName : ''
  );
  const [customerEmail, setCustomerEmail] = useState(currentUser.email || '');
  const [customerPhone, setCustomerPhone] = useState(currentUser.phone || '');
  const [customerCountry, setCustomerCountry] = useState(currentUser.country || 'Hungary');

  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');

  const totalTicketCount = cart.reduce((acc, i) => acc + i.quantity, 0);

  // Payment State (Stripe-Hosted Checkout — No Raw Card Numbers/CVCs Handled by App)
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isRevalidatingHold, setIsRevalidatingHold] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [cancelledNotice, setCancelledNotice] = useState('');
  const idempotencyKeyRef = useRef<string>(`chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  // Handle Stripe cancellation redirect (?status=cancelled&order_id=...&reservation_id=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('status') === 'cancelled') {
      const cancelledOrderId = params.get('order_id') || undefined;
      const cancelledResId = params.get('reservation_id') || undefined;
      const handleCancelCleanup = async () => {
        if (cancelledResId) {
          await releaseReservationTransaction(cancelledResId, 'released').catch(() => {});
        }
        await cancelStripeCheckoutSession({
          orderId: cancelledOrderId,
          reservationId: cancelledResId,
        });
        await refreshLiveInventory({ eventId: cart[0]?.eventId });
        // Re-acquire fresh 10-minute hold for current cart items so customer can retry seamlessly
        if (cart.length > 0) {
          await reserveItemsForCart(cart, cart[0]?.eventId);
        }
        idempotencyKeyRef.current = `chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        setCancelledNotice(
          'Your Stripe Checkout session was cancelled and no payment was charged. Your ticket selection is ready below whenever you would like to complete checkout.'
        );
      };
      void handleCancelCleanup();
      window.history.replaceState({}, '', '/checkout');
    }
  }, []);

  const isHoldExpired =
    Boolean(reservationExpiredNotice) ||
    (activeReservation === null && reservationTimeRemaining === 0);

  const handleReverifyAvailability = async () => {
    if (isRevalidatingHold || cart.length === 0) return;
    setIsRevalidatingHold(true);
    setErrorMsg('');
    clearReservationExpiredNotice();
    try {
      const eventId = cart[0]?.eventId || '';
      await refreshLiveInventory({ eventId });
      const res = await reserveItemsForCart(cart, eventId);
      if (!res.success) {
        setErrorMsg(
          res.error ||
            'Insufficient inventory remaining for your selection. Please return to the event page to pick from updated options.'
        );
      } else {
        idempotencyKeyRef.current = `chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      }
    } finally {
      setIsRevalidatingHold(false);
    }
  };

  const handleCompleteOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isProcessing) return;

    if (!termsAccepted) {
      setErrorMsg('Please accept the ticket purchase terms and conditions to proceed.');
      return;
    }
    if (!customerName.trim() || customerName.trim().length < 2) {
      setErrorMsg('Please enter the primary ticket holder full name.');
      return;
    }
    if (!customerEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      setErrorMsg('Please enter a valid email address for mobile ticket delivery.');
      return;
    }

    setIsProcessing(true);
    setErrorMsg('');
    setCancelledNotice('');
    clearReservationExpiredNotice();

    const eventId = cart[0]?.eventId || '';
    const attemptKey = idempotencyKeyRef.current;

    try {
      // 1. Live inventory check & atomic 10-minute reservation before creating Stripe Checkout Session
      const reservationResult = await reserveItemsForCart(cart, eventId, attemptKey);
      if (!reservationResult.success || !reservationResult.reservation) {
        await refreshLiveInventory({ eventId });
        setIsProcessing(false);
        setErrorMsg(
          reservationResult.error ||
            'Selected tickets are no longer available in live inventory.'
        );
        return;
      }

      // Populate attendee records from primary customer details
      const attendees = Array.from({ length: Math.max(1, totalTicketCount) }, () => ({
        fullName: customerName.trim(),
        email: customerEmail.trim(),
        ticketId: cart[0]?.ticketTypeId || 'tkt',
      }));

      // 2. Authoritative Server-Side Stripe Checkout Session Creation
      const sessionRes = await initiateStripeCheckoutSession({
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: customerPhone.trim(),
        customerCountry: customerCountry.trim(),
        billingAddress: {
          street: street.trim(),
          city: city.trim(),
          postalCode: postalCode.trim(),
          country: customerCountry.trim(),
        },
        attendees,
        idempotencyKey: attemptKey,
      });

      if (!sessionRes.success || !sessionRes.sessionUrl) {
        idempotencyKeyRef.current = `chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        setIsProcessing(false);
        setErrorMsg(
          sessionRes.message ||
            'Unable to initialize Stripe Checkout session. Please verify your information and try again.'
        );
        return;
      }

      if (sessionRes.order?.id) {
        onOrderCompleted(sessionRes.order.id);
      }

      // 3. Redirect customer to Stripe's PCI-compliant Hosted Checkout Page
      const targetUrl = sessionRes.sessionUrl;
      if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
        try {
          if (window.top && window.top !== window) {
            window.top.location.href = targetUrl;
          } else {
            window.location.assign(targetUrl);
          }
        } catch {
          window.location.assign(targetUrl);
        }
      } else {
        setIsProcessing(false);
        navigate(targetUrl);
      }
    } catch (err: any) {
      idempotencyKeyRef.current = `chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setIsProcessing(false);
      setErrorMsg(
        err?.message ||
          'Unable to connect to Stripe Checkout gateway. Please check your connection and try again.'
      );
    }
  };

  if (cart.length === 0) {
    navigate('/cart');
    return null;
  }

  return (
    <div className="bg-[#FFFFFF] min-h-screen py-8 sm:py-12 text-[#111827]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold text-[#163A63] uppercase tracking-wider mb-0.5">
              SECURE CHECKOUT · MASTROTICKETS
            </div>
            <h1 className="font-sports font-black text-3xl sm:text-4xl text-[#0B1F3A] uppercase tracking-tight">
              Complete Your Booking
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5 font-sans">
              Enter your contact, billing, and payment details to complete your official ticket reservation.
            </p>
          </div>

          {!isAuthenticated && (
            <div className="bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg px-3.5 py-2.5 text-xs flex items-center gap-3">
              <span className="text-[#475569]">
                Checking out as <strong className="text-[#0B1F3A]">Guest</strong> · No account needed
              </span>
              <button
                type="button"
                onClick={() => navigate('/login?next=/checkout')}
                className="text-[#123B67] font-semibold hover:underline whitespace-nowrap cursor-pointer"
              >
                Sign in
              </button>
            </div>
          )}
        </div>

        {/* Expired Reservation Recovery Banner OR Active Hold Countdown */}
        {isHoldExpired ? (
          <div className="mb-6 p-4 rounded-xl border border-red-200 bg-red-50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
              <div>
                <p className="font-sports font-bold text-sm text-[#991B1B] uppercase tracking-wide">
                  Reservation Hold Expired
                </p>
                <p className="text-xs text-red-800 mt-0.5 font-sans">
                  {reservationExpiredNotice ||
                    'Your 10-minute reservation expired and held tickets were returned to live inventory.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isRevalidatingHold}
                onClick={() => void handleReverifyAvailability()}
                className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white text-xs font-semibold uppercase tracking-wider rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRevalidatingHold ? 'animate-spin' : ''}`} />
                <span>Re-verify Stock & Hold</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mb-6 p-4 rounded-xl border border-[#E2E8F0] bg-[#F5F7FA] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#0B1F3A] text-white flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5 text-sky-400" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-sports font-bold text-sm text-[#0B1F3A] uppercase tracking-wide">
                    10-Minute Inventory Hold Active
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-[#15803D] uppercase tracking-wider border border-emerald-200">
                    {totalTicketCount} {totalTicketCount === 1 ? 'Ticket' : 'Tickets'} Reserved
                  </span>
                  {activeReservation?.reservationReference && (
                    <span className="text-[10px] font-mono text-[#64748B]">
                      Ref: {activeReservation.reservationReference}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#64748B] mt-0.5 font-sans">
                  Your selected ticket allocation is held exclusively. Complete checkout before expiration to prevent automatic inventory release.
                </p>
              </div>
            </div>
            <div className="flex items-center sm:flex-col items-end shrink-0 sm:pl-4 sm:border-l border-[#E2E8F0]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] mr-2 sm:mr-0">
                Hold Expires In:
              </span>
              <span
                className={`font-mono font-bold text-lg sm:text-xl ${
                  reservationTimeRemaining < 120 ? 'text-[#B91C1C] animate-pulse' : 'text-[#0B1F3A]'
                }`}
              >
                {String(Math.floor(reservationTimeRemaining / 60)).padStart(2, '0')}:
                {String(reservationTimeRemaining % 60).padStart(2, '0')}
              </span>
            </div>
          </div>
        )}

        <form onSubmit={handleCompleteOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Main Form Fields */}
          <div className="lg:col-span-8 space-y-5">
            
            {/* 1. Customer Contact Details */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
              <h3 className="font-sports font-bold text-lg text-[#0B1F3A] uppercase tracking-wide mb-3 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#0B1F3A] text-white text-[10px] flex items-center justify-center font-bold">
                  1
                </span>
                <span>Contact Details & Ticket Delivery</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div>
                  <label className="block text-[#475569] mb-1 font-medium">Primary Customer Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="Full legal name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-[#111827] focus:border-[#0B1F3A] focus:outline-none placeholder:text-[#94A3B8]"
                  />
                </div>

                <div>
                  <label className="block text-[#475569] mb-1 font-medium">Email for M-Tickets *</label>
                  <input
                    type="email"
                    required
                    placeholder="your.email@example.com"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-[#111827] focus:border-[#0B1F3A] focus:outline-none placeholder:text-[#94A3B8]"
                  />
                  <span className="text-[10px] text-[#64748B]">Use the same email to register and login abudhabi gp application</span>
                </div>

                <div>
                  <label className="block text-[#475569] mb-1 font-medium">Phone Number *</label>
                  <input
                    type="tel"
                    required
                    placeholder="+36 30 000 0000"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-[#111827] focus:border-[#0B1F3A] focus:outline-none placeholder:text-[#94A3B8]"
                  />
                </div>

                <div>
                  <label className="block text-[#475569] mb-1 font-medium">Country of Residence *</label>
                  <input
                    type="text"
                    required
                    placeholder="Country"
                    value={customerCountry}
                    onChange={(e) => setCustomerCountry(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-[#111827] focus:border-[#0B1F3A] focus:outline-none placeholder:text-[#94A3B8]"
                  />
                </div>
              </div>
            </div>

            {/* 2. Billing Address */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
              <h3 className="font-sports font-bold text-lg text-[#0B1F3A] uppercase tracking-wide mb-3 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#0B1F3A] text-white text-[10px] flex items-center justify-center font-bold">
                  2
                </span>
                <span>Billing Address & Invoicing</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div className="sm:col-span-2">
                  <label className="block text-[#475569] mb-1 font-medium">Street Address *</label>
                  <input
                    type="text"
                    required
                    placeholder="Building name, street, apartment/villa number"
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-[#111827] focus:border-[#0B1F3A] focus:outline-none placeholder:text-[#94A3B8]"
                  />
                </div>

                <div>
                  <label className="block text-[#475569] mb-1 font-medium">City *</label>
                  <input
                    type="text"
                    required
                    placeholder="Enter your city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-[#111827] focus:border-[#0B1F3A] focus:outline-none placeholder:text-[#94A3B8]"
                  />
                </div>

                <div>
                  <label className="block text-[#475569] mb-1 font-medium">Postal / ZIP Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="00000"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-[#111827] focus:border-[#0B1F3A] focus:outline-none placeholder:text-[#94A3B8]"
                  />
                </div>

              </div>
            </div>

            {/* 3. Stripe Hosted Payment Gateway (PCI-DSS Level 1) */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-sports font-bold text-lg text-[#0B1F3A] uppercase tracking-wide flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#0B1F3A] text-white text-[10px] flex items-center justify-center font-bold">
                    3
                  </span>
                  <span>Stripe Hosted Payment Gateway</span>
                </h3>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-[#15803D]/10 text-[#15803D] flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  <span>PCI-DSS Level 1</span>
                </span>
              </div>

              {cancelledNotice && (
                <div className="mb-3.5 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>{cancelledNotice}</span>
                </div>
              )}

              <div className="space-y-3.5 text-xs">
                <div className="p-4 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[#0B1F3A] font-semibold">
                      <CreditCard className="w-4 h-4 text-[#123B67]" />
                      <span>Redirect to Stripe Secure Checkout</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-[#475569]">
                      <span className="px-1.5 py-0.5 bg-white border border-[#CBD5E1] rounded">VISA</span>
                      <span className="px-1.5 py-0.5 bg-white border border-[#CBD5E1] rounded">MASTERCARD</span>
                      <span className="px-1.5 py-0.5 bg-white border border-[#CBD5E1] rounded">AMEX</span>
                      <span className="px-1.5 py-0.5 bg-white border border-[#CBD5E1] rounded">APPLE / GOOGLE PAY</span>
                    </div>
                  </div>
                  <p className="text-[#475569] leading-relaxed">
                    For your security, MastroTickets never collects or stores your credit card number or CVC. Clicking{' '}
                    <strong className="text-[#0B1F3A]">Proceed to Stripe Checkout</strong> locks your 10-minute ticket reservation and redirects you to Stripe&apos;s encrypted payment page to complete your purchase in USD.
                  </p>
                </div>

                <div className="p-3 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs flex items-center justify-between text-[#475569]">
                  <span>Authoritative Checkout Charge (USD):</span>
                  <span className="font-mono font-bold text-sm text-[#0B1F3A]">{formatPrice(grandTotal)}</span>
                </div>
              </div>
            </div>

            {/* Terms Checkbox & Error Message */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
              <div className="flex items-start gap-2.5 text-xs text-[#475569]">
                <input
                  type="checkbox"
                  id="terms"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-[#CBD5E1] bg-white accent-[#123B67] cursor-pointer"
                />
                <label htmlFor="terms" className="cursor-pointer font-sans">
                  I accept the <span className="text-[#0B1F3A] underline font-medium">Ticket Purchase Terms</span>, acknowledge that tickets are non-refundable except in case of promoter cancellation, and authorize payment via Stripe Hosted Checkout.
                </label>
              </div>

              {errorMsg && (
                <div className="mt-3.5 p-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-600 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>

          </div>

          {/* Sticky Summary & Place Order */}
          <div className="lg:col-span-4 sticky top-24 space-y-4">
            
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
              <h3 className="font-sports font-black text-xl text-[#0B1F3A] uppercase tracking-tight pb-3 border-b border-[#E2E8F0]">
                Booking Review
              </h3>

              <div className="py-3 space-y-2.5 text-xs border-b border-[#E2E8F0]">
                {cart.map((item) => {
                  const { vatExcluded, vatRate } = getItemVatInfo(item);
                  return (
                    <div key={item.id} className="flex justify-between text-[#475569]">
                      <div className="truncate pr-2">
                        <p className="font-semibold text-[#111827] truncate">{item.ticketName}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {item.raceDay} · Qty {item.quantity}
                          {vatExcluded ? ` (+${vatRate}% VAT)` : ''}
                        </p>
                      </div>
                      <span className="font-mono text-[#111827] font-semibold tabular-nums shrink-0">
                        {formatPrice(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="py-3 space-y-2 text-xs text-[#64748B] border-b border-[#E2E8F0]">
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span className="font-mono text-[#111827] font-semibold">{formatPrice(subtotal)}</span>
                </div>
                {tax > 0 && (
                  <div className="flex justify-between">
                    <span>VAT (Excluded):</span>
                    <span className="font-mono text-[#111827] font-semibold">+{formatPrice(tax)}</span>
                  </div>
                )}
                {appliedDiscount && (
                  <div className="flex justify-between text-[#15803D]">
                    <span>Discount:</span>
                    <span className="font-mono">-{formatPrice(discountAmount)}</span>
                  </div>
                )}
              </div>

              <div className="pt-3 pb-5">
                <div className="flex justify-between items-baseline">
                  <span className="font-sports font-bold text-base text-[#0B1F3A] uppercase tracking-wide">
                    Total Due
                  </span>
                  <span className="font-mono font-bold text-2xl text-[#0B1F3A] tabular-nums">
                    {formatPrice(grandTotal)}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={isProcessing || isHoldExpired}
                className="w-full py-3 bg-[#123B67] hover:bg-[#1D5288] text-white text-xs font-semibold uppercase tracking-wider rounded transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isProcessing ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Creating Secure Stripe Session...</span>
                  </>
                ) : isHoldExpired ? (
                  <>
                    <Clock className="w-4 h-4" />
                    <span>Hold Expired · Re-verify Stock Above</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Proceed to Stripe Checkout ({formatPrice(grandTotal)})</span>
                  </>
                )}
              </button>

              <div className="mt-3.5 text-[11px] text-[#64748B] text-center flex items-center justify-center gap-1.5 font-sans">
                <ShieldCheck className="w-4 h-4 text-[#15803D]" />
                <span>PCI-DSS Level 1 · Hosted Stripe Checkout</span>
              </div>
            </div>

          </div>

        </form>

      </div>
    </div>
  );
};
