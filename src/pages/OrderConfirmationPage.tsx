import React, { useState, useEffect } from 'react';
import { useStore } from '../services/store';
import { extractOrderConfirmationDetails } from '../services/orderConfirmationTemplate';
import { Order } from '../types';
import { OrderVerificationShimmer } from '../components/ShimmerSkeleton';
import {
  CheckCircle2,
  Printer,
  Mail,
  Calendar,
  MapPin,
  ShieldCheck,
  ArrowRight,
  Smartphone,
  Clock,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';

interface OrderConfirmationPageProps {
  orderId: string;
  navigate: (path: string) => void;
}

export const OrderConfirmationPage: React.FC<OrderConfirmationPageProps> = ({ orderId, navigate }) => {
  const {
    getAccessibleCustomerOrders,
    orders,
    formatPrice,
    isAuthenticated,
    verifyStripeCheckoutSession,
  } = useStore();

  const [isVerifying, setIsVerifying] = useState<boolean>(true);
  const [verifiedOrderFromServer, setVerifiedOrderFromServer] = useState<Order | null>(null);
  const [verificationError, setVerificationError] = useState<string | null>(null);

  const runVerification = async () => {
    setIsVerifying(true);
    setVerificationError(null);
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('session_id') || undefined;

    const result = await verifyStripeCheckoutSession({
      orderId: orderId || undefined,
      sessionId,
    });

    if (result.order) {
      setVerifiedOrderFromServer(result.order);
    } else if (!result.success && result.message) {
      setVerificationError(result.message);
    }
    setIsVerifying(false);
  };

  useEffect(() => {
    void runVerification();
  }, [orderId]);

  const accessibleOrders = getAccessibleCustomerOrders();
  const localMatch = orderId
    ? accessibleOrders.find((o) => o.id === orderId || o.orderNumber === orderId) ||
      orders.find((o) => o.id === orderId || o.orderNumber === orderId)
    : accessibleOrders[0];

  const order = verifiedOrderFromServer || localMatch;

  if (isVerifying && (!order || order.status === 'pending_payment')) {
    return (
      <div className="bg-[#FFFFFF] min-h-[70vh] py-10 px-4 text-[#111827] font-sans">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex flex-col items-center justify-center text-center">
            <div className="w-8 h-8 border-2 border-[#123B67] border-t-transparent rounded-full animate-spin mb-3" />
            <h2 className="font-sports font-bold text-xl text-[#0B1F3A] uppercase">
              Verifying Payment with Stripe Gateway...
            </h2>
            <p className="text-xs text-[#64748B] mt-1">
              Confirming your transaction and generating official 2D barcode ticket passes.
            </p>
          </div>
          <OrderVerificationShimmer />
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="bg-[#FFFFFF] min-h-[60vh] flex items-center justify-center text-[#111827] font-sans">
        <p className="text-sm text-[#64748B]">
          {verificationError || 'Order not found.'}{' '}
          <button onClick={() => navigate('/')} className="text-[#123B67] underline ml-1 cursor-pointer">
            Return to Home
          </button>
        </p>
      </div>
    );
  }

  // Phase 7: Never assume payment succeeded merely because the customer visited the success URL
  const isPaymentConfirmed = order.status === 'confirmed' || order.status === 'paid';

  if (!isPaymentConfirmed) {
    const isPending = order.status === 'pending_payment';
    const isFailed = order.status === 'payment_failed';
    const isExpired = order.status === 'expired';
    const isCancelled = order.status === 'cancelled';

    return (
      <div className="bg-[#FFFFFF] min-h-[70vh] py-12 px-4 text-[#111827] font-sans">
        <div className="max-w-xl mx-auto bg-white border border-[#E2E8F0] rounded-xl p-6 sm:p-8 text-center shadow-xs">
          <div
            className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3 border ${
              isPending
                ? 'bg-amber-50 text-amber-700 border-amber-200'
                : 'bg-red-50 text-red-600 border-red-200'
            }`}
          >
            {isPending ? <Clock className="w-6 h-6" /> : <AlertTriangle className="w-6 h-6" />}
          </div>

          <div className="text-xs font-mono font-bold uppercase tracking-wider text-[#64748B] mb-1">
            Order Reference: {order.orderNumber} · Status: {order.status.replace('_', ' ')}
          </div>

          <h1 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-tight">
            {isPending
              ? 'Payment Confirmation Pending'
              : isFailed
                ? 'Payment Authorization Failed'
                : isExpired
                  ? 'Checkout Session Expired'
                  : isCancelled
                    ? 'Checkout Session Cancelled'
                    : `Order Status: ${order.status}`}
          </h1>

          <p className="text-xs sm:text-sm text-[#64748B] mt-2 leading-relaxed">
            {isPending
              ? 'Your order has been created, and we are awaiting final payment confirmation from Stripe. If you have completed payment, click below to refresh your payment status.'
              : order.failureReason ||
                'Your Stripe payment has not been completed, and any held ticket inventory has been released.'}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
            <button
              type="button"
              onClick={() => void runVerification()}
              disabled={isVerifying}
              className="px-4 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white text-xs font-semibold uppercase tracking-wider rounded flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isVerifying ? 'animate-spin' : ''}`} />
              <span>Re-check Payment Status</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/checkout')}
              className="px-4 py-2 bg-[#F5F7FA] hover:bg-[#E2E8F0] border border-[#E2E8F0] text-[#0B1F3A] text-xs font-semibold uppercase tracking-wider rounded cursor-pointer"
            >
              Return to Checkout
            </button>
          </div>
        </div>
      </div>
    );
  }

  const details = extractOrderConfirmationDetails(order, formatPrice);

  return (
    <div className="bg-[#FFFFFF] min-h-screen py-8 sm:py-12 text-[#111827]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Success Header Banner */}
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 text-center mb-6 no-print shadow-xs">
          <div className="w-12 h-12 bg-emerald-50 text-[#15803D] rounded-full flex items-center justify-center mx-auto mb-3 border border-emerald-200">
            <CheckCircle2 className="w-6 h-6" />
          </div>

          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D] mb-2">
            <ShieldCheck className="w-4 h-4" />
            <span>Your order with order ID {details.orderId} is confirmed</span>
          </div>

          <h1 className="font-sports font-black text-3xl sm:text-4xl text-[#0B1F3A] uppercase tracking-tight">
            Congratulations! You&rsquo;re on your way to {details.eventName}!
          </h1>

          <p className="text-xs sm:text-sm text-[#64748B] mt-1.5 max-w-2xl mx-auto font-sans">
            Thank you for buying tickets for <strong className="text-[#111827]">{details.eventName}</strong> at{' '}
            <strong className="text-[#111827]">{details.venue}</strong> using{' '}
            <strong className="text-[#0B1F3A]">MastroTickets</strong>. A full confirmation email has been sent to{' '}
            <strong className="text-[#111827]">{details.customerEmail}</strong>.
          </p>

          {/* Quick Action Toolbar */}
          <div className="flex flex-wrap items-center justify-center gap-3 mt-5">
            <button
              onClick={() => navigate(`/orders/${order.id}/tickets`)}
              className="px-4 py-2 bg-[#0B1F3A] hover:bg-[#163A63] text-white text-xs font-semibold uppercase tracking-wider rounded transition-colors flex items-center gap-2 cursor-pointer shadow-xs"
            >
              <Printer className="w-4 h-4 text-white" />
              <span>Print All Vouchers</span>
            </button>

            <button
              onClick={() => navigate('/account')}
              className="px-5 py-2 bg-[#123B67] hover:bg-[#1D5288] text-white text-xs font-semibold uppercase tracking-wider rounded transition-colors flex items-center gap-2 cursor-pointer shadow-xs"
            >
              <span>Track Your Order</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Concise Mobile Ticket Transfer + Event & Order Information Summary */}
        <div className="mb-6 grid grid-cols-1 lg:grid-cols-12 gap-5 no-print">
          {/* Mobile Ticket Transfer Instructions */}
          <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2.5 mb-3">
                <div className="w-9 h-9 rounded-lg bg-[#0B1F3A] text-white flex items-center justify-center shrink-0">
                  <Smartphone className="w-4.5 h-4.5 text-sky-300" />
                </div>
                <div>
                  <h2 className="font-sports font-bold text-lg text-[#0B1F3A] uppercase tracking-wide leading-tight">
                    Mobile Ticket Transfer Instructions
                  </h2>
                  <p className="text-[11px] text-[#64748B] font-sans">
                    Convenient &amp; secure digital ticketing system
                  </p>
                </div>
              </div>

              <div className="mb-3.5 px-3.5 py-2.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs text-[#111827] font-sans">
                <span className="text-[#64748B]">Your tickets will be transferred to: </span>
                <strong className="text-[#0B1F3A]">{details.customerEmail}</strong>
              </div>

              <ol className="space-y-2 text-xs text-[#475569] font-sans list-decimal pl-4">
                <li>
                  Watch for an email from the Abu Dhabi GP application or the team/venue when your tickets are ready (check spam for{' '}
                  <strong className="text-[#111827]">&ldquo;Your Ticket Transfer&rdquo;</strong>).
                </li>
                <li>
                  Create or log in to your Abu Dhabi GP application / venue account using the{' '}
                  <strong className="text-[#111827]">same email address</strong> used on MastroTickets (in the country of the event).
                </li>
                <li>
                  Follow the transfer link, download the official{' '}
                  <a
                    href="https://play.google.com/store/apps/details?id=com.ethara.adgp&pcampaignid=web_share"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#123B67] underline font-medium hover:text-[#0B1F3A]"
                  >
                    Abu Dhabi GP App (Google Play)
                  </a>
                  , and present your mobile ticket at entry.
                </li>
              </ol>
            </div>

            <div className="mt-4 pt-3.5 border-t border-[#E2E8F0] flex items-start gap-2.5 text-xs text-[#475569] font-sans">
              <Clock className="w-4 h-4 text-[#123B67] shrink-0 mt-0.5" />
              <div>
                <strong className="text-[#0B1F3A] block">When will I receive my tickets?</strong>
                <span className="text-[#64748B]">
                  We are already in touch with the seller to deliver as early as possible. Live event tickets are often released up to 24 hours before the event. All sales are final —{' '}
                  <button
                    type="button"
                    onClick={() => navigate('/help')}
                    className="text-[#123B67] font-semibold hover:underline cursor-pointer"
                  >
                    visit our FAQ &amp; Help Centre
                  </button>
                  .
                </span>
              </div>
            </div>
          </div>

          {/* Event Information & Order Information Card */}
          <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 shadow-xs space-y-5">
            <div>
              <h3 className="font-sports font-bold text-base text-[#0B1F3A] uppercase tracking-wide pb-2 border-b border-[#E2E8F0] mb-3">
                Event Information
              </h3>
              <dl className="space-y-2 text-xs font-sans">
                <div className="flex justify-between gap-3">
                  <dt className="text-[#64748B] shrink-0">Order ID:</dt>
                  <dd className="font-mono font-bold text-[#0B1F3A] text-right">{details.orderId}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#64748B] shrink-0">Event:</dt>
                  <dd className="font-semibold text-[#111827] text-right">{details.eventName}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#64748B] shrink-0">Ticket(s):</dt>
                  <dd className="text-[#111827] text-right">
                    Section {details.section}, Row {details.row} ({details.ticketCount} Ticket{details.ticketCount > 1 ? 's' : ''})
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#64748B] shrink-0">Venue:</dt>
                  <dd className="text-[#111827] text-right">{details.venue}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#64748B] shrink-0">Date:</dt>
                  <dd className="text-[#111827] text-right">{details.eventDate}</dd>
                </div>
              </dl>
            </div>

            <div className="pt-4 border-t border-[#E2E8F0]">
              <h3 className="font-sports font-bold text-base text-[#0B1F3A] uppercase tracking-wide pb-2 border-b border-[#E2E8F0] mb-3">
                Order Information
              </h3>
              <dl className="space-y-2 text-xs font-sans">
                <div className="flex justify-between gap-3">
                  <dt className="text-[#64748B] shrink-0">Customer Name:</dt>
                  <dd className="font-semibold text-[#111827] text-right">{details.customerName}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#64748B] shrink-0">Payment Method:</dt>
                  <dd className="font-mono text-[#111827] text-right">{details.paymentMethodLabel}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#64748B] shrink-0">Number of Tickets:</dt>
                  <dd className="font-mono text-[#111827] text-right">{details.ticketCount}</dd>
                </div>
                <div className="flex justify-between gap-3 pt-1">
                  <dt className="text-[#0B1F3A] font-semibold shrink-0">Total Charge:</dt>
                  <dd className="font-mono font-bold text-base text-[#0B1F3A] text-right">{details.totalFormatted}</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>

        {/* Optional Guest Order Account Linking Prompt */}
        {!isAuthenticated && (
          <div className="mb-8 bg-[#071629] text-white border border-[#163A63] rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 no-print shadow-xs">
            <div>
              <p className="text-sm font-semibold text-white">
                Checked out as a guest? Save this booking to a free account.
              </p>
              <p className="text-xs text-slate-300 mt-1 font-sans">
                Create an account with <strong className="text-white">{order.customerEmail}</strong> (via Google or Email/Password) to securely link order{' '}
                <span className="font-mono text-sky-300">{order.orderNumber}</span> and track your tickets on any device.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                navigate(`/register?email=${encodeURIComponent(order.customerEmail)}&next=/account`)
              }
              className="px-4 py-2.5 bg-white hover:bg-slate-100 text-[#0B1F3A] text-xs font-bold uppercase tracking-wider rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
            >
              <span>Create Account &amp; Link Order</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Order Confirmation Receipt Section */}
        <div className="space-y-4">
          <div className="bg-[#FEF3C7] border border-[#F59E0B]/30 rounded-xl p-4 text-xs text-[#92400E] space-y-1 shadow-xs">
            <p className="font-bold uppercase tracking-wide">
              Notice: This is not an official e-ticket, this is confirmation receipt only.
            </p>
            <p className="font-sans text-[#78350F]">
              Official M-Ticket will receive only through the Abu Dhabi GP application as M-Ticket. MastroTickets will share that to your purchased or registered email in mastrotickets.co — use the same email to register or login the Abu Dhabi GP app.
            </p>
          </div>

          <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
            <h2 className="font-sports font-black text-xl sm:text-2xl text-[#0B1F3A] uppercase tracking-wide flex items-center gap-2">
              <span>Order Confirmation Receipt</span>
              <span className="text-xs font-mono font-normal text-[#64748B]">
                ({order.tickets.length} pass{order.tickets.length > 1 ? 'es' : ''})
              </span>
            </h2>
            <span className="text-xs text-[#64748B] hidden sm:inline">
              Confirmation Vouchers
            </span>
          </div>

          {order.tickets.map((tkt) => (
            <div
              key={tkt.id}
              className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-xs print:border-black print:bg-white print:text-black"
            >
              <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-[#E2E8F0] print:divide-black">
                {/* Left Ticket Stub / Circuit info (8 cols) */}
                <div className="md:col-span-8 p-5 sm:p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <img
                          src="/assets/aistudio/mastro-logo_504ab54e.png"
                          alt="Mastro Tickets"
                          className="h-7 sm:h-8 w-auto object-contain"
                        />
                        <span className="text-[10px] text-[#64748B] font-mono hidden sm:inline">OFFICIAL PASS</span>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-[#15803D] uppercase tracking-wider border border-emerald-200 print:border-black">
                        OFFICIAL ADMISSION
                      </span>
                    </div>

                    <h3 className="font-sports font-black text-2xl text-[#0B1F3A] print:text-black uppercase tracking-wide">
                      {tkt.eventName}
                    </h3>

                    <p className="text-xs text-[#123B67] font-semibold uppercase tracking-wider mt-0.5">
                      {tkt.raceDay} · {tkt.category}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-4 text-xs text-[#475569] print:text-black">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#123B67]" />
                        <span>{tkt.circuit}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
                        <span>Gate Open: 08:00 GST</span>
                      </div>
                    </div>
                  </div>

                  {/* Seating Coordinate Box */}
                  <div className="mt-4 pt-3 border-t border-[#E2E8F0] print:border-black grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="text-[10px] text-[#64748B] uppercase block font-medium">Holder</span>
                      <strong className="text-[#111827] print:text-black text-xs truncate block">{tkt.attendeeName}</strong>
                    </div>

                    <div>
                      <span className="text-[10px] text-[#64748B] uppercase block font-medium">Section / Area</span>
                      <strong className="text-[#111827] print:text-black text-xs truncate block">{tkt.section}</strong>
                    </div>

                    <div>
                      <span className="text-[10px] text-[#64748B] uppercase block font-medium">Row</span>
                      <strong className="text-[#123B67] text-xs font-mono block">{tkt.row || 'Open'}</strong>
                    </div>

                    <div>
                      <span className="text-[10px] text-[#64748B] uppercase block font-medium">Seat</span>
                      <strong className="text-[#123B67] text-xs font-mono block">{tkt.seat || 'Open'}</strong>
                    </div>
                  </div>

                  {/* Security Hash & Order reference */}
                  <div className="mt-3 pt-2.5 border-t border-[#E2E8F0] text-[10px] text-[#64748B] flex justify-between font-mono">
                    <span>VOUCHER ID: {tkt.ticketNumber}</span>
                    <span>ORDER: {order.orderNumber}</span>
                  </div>
                </div>

                {/* Right Barcode & QR Code Section (4 cols) */}
                <div className="md:col-span-4 p-5 sm:p-6 bg-[#F5F7FA] print:bg-white flex flex-col items-center justify-between text-center gap-3">
                  <div className="w-full">
                    <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider block mb-1.5">
                      Scan at Turnstile Gate
                    </span>

                    <div className="p-2 bg-white rounded-lg inline-block mx-auto border border-[#E2E8F0] shadow-2xs">
                      <img
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=130x130&data=${encodeURIComponent(
                          tkt.qrCodeValue
                        )}`}
                        alt="Ticket Gate QR Code"
                        className="w-24 h-24"
                      />
                    </div>
                  </div>

                  {/* Barcode */}
                  <div className="w-full">
                    <div className="h-7 bg-white p-1 rounded border border-[#E2E8F0] flex items-center justify-around overflow-hidden">
                      {Array.from({ length: 44 }).map((_, bIdx) => (
                        <span
                          key={bIdx}
                          className="bg-black inline-block h-full"
                          style={{
                            width: `${bIdx % 3 === 0 ? 3 : bIdx % 2 === 0 ? 1 : 2}px`
                          }}
                        />
                      ))}
                    </div>
                    <span className="text-[10px] font-mono text-[#64748B] mt-1 block">{tkt.barcode}</span>
                  </div>

                  <div className="text-[10px] text-[#64748B]">
                    Authorized Electronic Entry · MastroTickets
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-[#E2E8F0] w-full no-print">
                    <button
                      onClick={() => navigate(`/tickets/print/${tkt.ticketNumber}`)}
                      className="flex-1 py-1.5 px-2 bg-white hover:bg-[#F5F7FA] border border-[#E2E8F0] text-[#0B1F3A] text-[11px] font-semibold rounded flex items-center justify-center gap-1 cursor-pointer transition-colors shadow-2xs"
                    >
                      <Printer className="w-3 h-3 text-[#123B67]" />
                      <span>Print Voucher</span>
                    </button>
                    <button
                      onClick={() => navigate(`/verify-ticket/${tkt.ticketNumber}`)}
                      className="flex-1 py-1.5 px-2 bg-[#123B67] hover:bg-[#1D5288] text-white text-[11px] font-semibold rounded flex items-center justify-center gap-1 cursor-pointer transition-colors shadow-2xs"
                    >
                      <ShieldCheck className="w-3 h-3 text-emerald-300" />
                      <span>Verify Pass</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Billing & Invoice Summary */}
        <div className="mt-6 bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs no-print">
          <h3 className="font-sports font-bold text-base text-[#0B1F3A] uppercase tracking-wide mb-3">
            Billing &amp; Invoice Details
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs text-[#475569]">
            <div>
              <span className="text-[#64748B] block">Customer:</span>
              <strong className="text-[#111827]">{order.customerName}</strong>
              <p className="text-[11px] text-[#64748B]">{order.customerEmail}</p>
            </div>

            <div>
              <span className="text-[#64748B] block">Billing Address:</span>
              <p className="text-[#111827]">{order.billingAddress.street}</p>
              <p>
                {order.billingAddress.city}, {order.billingAddress.postalCode}
              </p>
              <p>{order.billingAddress.country}</p>
            </div>

            <div>
              <span className="text-[#64748B] block">Payment Reference:</span>
              <p className="text-[#111827] font-mono">{details.paymentMethodLabel}</p>
              <p className="text-[11px] text-[#15803D]">Status: {order.status.toUpperCase()}</p>
            </div>

            <div>
              <span className="text-[#64748B] block">Amount Paid (inc. VAT):</span>
              <strong className="text-base font-bold text-[#0B1F3A] font-mono">{details.totalFormatted}</strong>
              <p className="text-[11px] text-[#64748B]">Invoice #INV-{order.orderNumber.replace('MST-', '')}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
