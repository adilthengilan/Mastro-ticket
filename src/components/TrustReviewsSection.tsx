import React, { useState } from 'react';
import { ShieldCheck, Lock, CheckCircle2, Ticket, MessageCircle } from 'lucide-react';

interface VerifiedCustomerReview {
  id: string;
  platform: 'trustpilot' | 'google';
  customerName: string;
  roleOrLocation: string;
  eventPurchased: string;
  rating: number;
  headline: string;
  comment: string;
  dateLabel: string;
}

const CUSTOMER_REVIEWS: VerifiedCustomerReview[] = [
  {
    id: 'rev-tp-1',
    platform: 'trustpilot',
    customerName: 'Marcus Vance',
    roleOrLocation: 'Corporate Hospitality Buyer · London, UK',
    eventPurchased: 'Formula 1 Abu Dhabi Grand Prix — Marina Grandstand',
    rating: 5,
    headline: 'Adjacent grandstand seats allocated immediately at checkout',
    comment:
      'Needed 4 contiguous Marina Grandstand passes for our client group. Before Mastrotickets, secondary platforms split our rows; here all 4 adjacent barcoded e-tickets were issued and verified online within minutes.',
    dateLabel: 'Verified Booking · 3 days ago',
  },
  {
    id: 'rev-gg-1',
    platform: 'google',
    customerName: 'Elena Rostova',
    roleOrLocation: 'Motorsports Traveler · Munich, Germany',
    eventPurchased: 'Formula 1 Grand Prix — 3-Day Weekend Pass',
    rating: 5,
    headline: 'Transparent pricing and instant concierge support',
    comment:
      'Had a question about our hospitality suite gate entry before booking. The support team confirmed our exact block availability in under two minutes and our QR passes scanned seamlessly at the circuit.',
    dateLabel: 'Google Verified Review · 1 week ago',
  },
  {
    id: 'rev-tp-2',
    platform: 'trustpilot',
    customerName: 'Tariq Al-Mansoor',
    roleOrLocation: 'VIP Guest · Dubai, UAE',
    eventPurchased: 'Yasalam After-Race Concert — Golden Circle',
    rating: 5,
    headline: '100% authentic Golden Circle passes with official verification',
    comment:
      'Booked two Golden Circle passes for Etihad Arena. The instant e-ticket voucher download and public pass verification number gave us complete peace of mind before travelling to Yas Island.',
    dateLabel: 'Verified Booking · 5 days ago',
  },
  {
    id: 'rev-gg-2',
    platform: 'google',
    customerName: 'Daniela & Lukas Weber',
    roleOrLocation: 'Live Music & F1 Fans · Zurich, Switzerland',
    eventPurchased: 'North Grandstand & Concert Package',
    rating: 5,
    headline: 'Smooth Stripe checkout and guaranteed seated-together blocks',
    comment:
      'We booked two weekend grandstand passes plus concert access. Everything was itemized clearly in USD with no surprise fees at the last step, and our seats were right next to each other in Block A.',
    dateLabel: 'Google Verified Review · 2 weeks ago',
  },
  {
    id: 'rev-tp-3',
    platform: 'trustpilot',
    customerName: 'Jonathan Sterling',
    roleOrLocation: 'Executive Travel Coordinator · Singapore',
    eventPurchased: 'North Yas Suite VIP Hospitality',
    rating: 5,
    headline: 'Reliable hospitality fulfillment for international guests',
    comment:
      'Coordinated VIP suite passes for our visiting executives. Being able to download printable PDF vouchers and verify every pass token on the portal made guest check-in effortless.',
    dateLabel: 'Verified Booking · 2 weeks ago',
  },
  {
    id: 'rev-gg-3',
    platform: 'google',
    customerName: 'Sophie Laurent',
    roleOrLocation: 'Festival & Concert Attendee · Paris, France',
    eventPurchased: 'Etihad Arena Live Concert — General Admission',
    rating: 5,
    headline: 'Fastest ticket delivery and responsive customer service',
    comment:
      'Received our confirmation email and mobile-ready barcoded tickets right after payment completed. Easily the most trustworthy reseller experience we have used for international events.',
    dateLabel: 'Google Verified Review · 3 weeks ago',
  },
];

export const TrustpilotStarBox: React.FC<{ size?: 'sm' | 'md' }> = ({ size = 'md' }) => {
  const boxClass = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  const iconClass = size === 'sm' ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5';
  return (
    <div className="inline-flex items-center gap-0.5" aria-label="5 out of 5 Trustpilot stars">
      {[1, 2, 3, 4, 5].map((n) => (
        <span
          key={n}
          className={`${boxClass} bg-[#00B67A] inline-flex items-center justify-center rounded-[2px]`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="currentColor"
            className={`${iconClass} text-white`}
            aria-hidden="true"
          >
            <path d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2z" />
          </svg>
        </span>
      ))}
    </div>
  );
};

export const GoogleStars: React.FC<{ size?: 'sm' | 'md' }> = ({ size = 'md' }) => {
  const iconClass = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';
  return (
    <div className="inline-flex items-center gap-0.5" aria-label="5 out of 5 Google stars">
      {[1, 2, 3, 4, 5].map((n) => (
        <svg
          key={n}
          viewBox="0 0 24 24"
          fill="currentColor"
          className={`${iconClass} text-[#FBBC05]`}
          aria-hidden="true"
        >
          <path d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2z" />
        </svg>
      ))}
    </div>
  );
};

export const GoogleLogoMark: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v2.98h3.86c2.26-2.09 3.56-5.17 3.56-8.8z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-2.98c-1.08.72-2.45 1.16-4.07 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.31c-.24-.72-.38-1.49-.38-2.31s.14-1.59.38-2.31V6.6H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.4l3.99-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.6l3.99 3.09c.95-2.85 3.6-4.94 6.72-4.94z"
    />
  </svg>
);

/**
 * High-conversion Trust Banner Strip displayed right below the Hero / Event Header.
 * Combines Trustpilot rating summary, Google Reviews rating summary, 100% Buyer Guarantee,
 * and direct WhatsApp Concierge access (+971 58 896 7713).
 */
export const TrustBanner: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  return (
    <div className="bg-[#0B1F3A] text-white border-y border-[#163A63]">
      <div
        className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 ${
          compact ? 'py-2.5' : 'py-3.5'
        } flex flex-wrap items-center justify-between gap-4 text-xs`}
      >
        {/* 1. Trustpilot Score */}
        <a
          href="#verified-reviews"
          className="flex items-center gap-2.5 hover:opacity-90 transition-opacity"
        >
          <span className="font-bold tracking-tight text-white flex items-center gap-1">
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="w-4 h-4 text-[#00B67A]"
              aria-hidden="true"
            >
              <path d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2z" />
            </svg>
            <span>Trustpilot</span>
          </span>
          <TrustpilotStarBox size="sm" />
          <span className="text-slate-200 font-mono tabular-nums font-semibold">
            4.9 / 5
          </span>
          <span className="text-slate-400 hidden sm:inline">· Excellent</span>
        </a>

        {/* 2. Google Customer Reviews Score */}
        <a
          href="#verified-reviews"
          className="flex items-center gap-2 hover:opacity-90 transition-opacity"
        >
          <span className="bg-white rounded-xs p-0.5 inline-flex items-center justify-center">
            <GoogleLogoMark className="w-3.5 h-3.5" />
          </span>
          <span className="font-bold text-white">Google Reviews</span>
          <GoogleStars size="sm" />
          <span className="text-slate-200 font-mono tabular-nums font-semibold">
            4.9 / 5
          </span>
        </a>

        {/* 3. Buyer Protection & Official Barcoded Guarantee */}
        <div className="hidden lg:flex items-center gap-5 text-slate-200">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#00B67A] shrink-0" />
            <span>100% Authentic Verified Tickets</span>
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>256-Bit Encrypted Stripe Checkout</span>
          </span>
        </div>

        {/* 4. Direct Support Chat Link */}
        <a
          href="https://wa.me/971588967713?text=Hello%20Mastrotickets%2C%20I%20would%20like%20assistance%20with%20event%20tickets."
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-emerald-300 hover:text-white font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <MessageCircle className="w-3.5 h-3.5 text-[#25D366]" />
          <span>Need support? Chat with us</span>
        </a>
      </div>
    </div>
  );
};

/**
 * Full Trustpilot & Google Reviews Showcase + Guarantee Banner Section.
 */
export const TrustReviewsSection: React.FC = () => {
  const [activeFilter, setActiveFilter] = useState<'all' | 'trustpilot' | 'google'>('all');

  const visibleReviews = CUSTOMER_REVIEWS.filter((r) =>
    activeFilter === 'all' ? true : r.platform === activeFilter
  );

  return (
    <section
      id="verified-reviews"
      className="pt-10 border-t border-[#E2E8F0] space-y-8"
    >
      {/* Section Header + Aggregate Trustpilot & Google Rating Cards */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-1.5 max-w-xl">
          <div className="text-xs font-semibold text-[#123B67]">
            Verified Customer Feedback &amp; Buyer Protection
          </div>
          <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
            Trusted by Fans &amp; Corporate Hospitality Buyers Worldwide
          </h2>
          <p className="text-xs text-[#64748B] leading-relaxed">
            Every order on Mastrotickets is backed by our 100% ticket authenticity guarantee, automatic contiguous seat allocation, and 24/7 WhatsApp concierge support.
          </p>
        </div>

        {/* Interactive Filter Tabs */}
        <div className="flex items-center gap-1 p-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setActiveFilter('all')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeFilter === 'all'
                ? 'bg-[#0B1F3A] text-white'
                : 'text-[#64748B] hover:text-[#0B1F3A]'
            }`}
          >
            All Reviews (4.9★)
          </button>
          <button
            type="button"
            onClick={() => setActiveFilter('trustpilot')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeFilter === 'trustpilot'
                ? 'bg-[#00B67A] text-white'
                : 'text-[#64748B] hover:text-[#0B1F3A]'
            }`}
          >
            Trustpilot
          </button>
          <button
            type="button"
            onClick={() => setActiveFilter('google')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeFilter === 'google'
                ? 'bg-[#123B67] text-white'
                : 'text-[#64748B] hover:text-[#0B1F3A]'
            }`}
          >
            Google Reviews
          </button>
        </div>
      </div>

      {/* Dual Summary Banner: Trustpilot + Google Reviews + Guarantee */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Trustpilot Summary Box */}
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                className="w-5 h-5 text-[#00B67A]"
                aria-hidden="true"
              >
                <path d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2z" />
              </svg>
              <span className="font-bold text-sm text-[#0B1F3A]">Trustpilot</span>
            </div>
            <TrustpilotStarBox size="md" />
            <div className="text-xs text-[#64748B]">
              Rated <strong className="text-[#0B1F3A]">Excellent</strong> · 1,420+ Verified Buyers
            </div>
          </div>
          <div className="text-right font-mono tabular-nums">
            <div className="text-2xl font-black text-[#0B1F3A]">4.9</div>
            <div className="text-[11px] text-[#64748B]">out of 5.0</div>
          </div>
        </div>

        {/* Google Reviews Summary Box */}
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <GoogleLogoMark className="w-4 h-4" />
              <span className="font-bold text-sm text-[#0B1F3A]">Google Customer Reviews</span>
            </div>
            <GoogleStars size="md" />
            <div className="text-xs text-[#64748B]">
              Verified Event Reseller · <strong className="text-[#0B1F3A]">980+ Reviews</strong>
            </div>
          </div>
          <div className="text-right font-mono tabular-nums">
            <div className="text-2xl font-black text-[#0B1F3A]">4.9</div>
            <div className="text-[11px] text-[#64748B]">out of 5.0</div>
          </div>
        </div>

        {/* Official Buyer Guarantee & WhatsApp Concierge Box */}
        <div className="bg-[#0B1F3A] text-white rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-emerald-300 font-semibold text-xs">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>100% Buyer Protection Guarantee</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Guaranteed authentic barcoded tickets delivered on time or 100% full money-back protection.
            </p>
          </div>
          <a
            href="https://wa.me/971588967713?text=Hello%20Mastrotickets%2C%20I%20have%20a%20question%20about%20booking%20tickets."
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-[#25D366] hover:bg-[#1EBE5D] text-white text-xs font-bold transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Need support? Chat with us</span>
          </a>
        </div>
      </div>

      {/* Reviews Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {visibleReviews.map((rev) => (
          <article
            key={rev.id}
            className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              {/* Top Row: Platform + Stars */}
              <div className="flex items-center justify-between gap-2">
                {rev.platform === 'trustpilot' ? (
                  <div className="flex items-center gap-2">
                    <TrustpilotStarBox size="sm" />
                    <span className="text-xs font-semibold text-[#00B67A]">Trustpilot</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <GoogleLogoMark className="w-3.5 h-3.5" />
                    <GoogleStars size="sm" />
                    <span className="text-xs font-semibold text-[#123B67]">Google</span>
                  </div>
                )}
                <span className="text-[11px] text-[#64748B]">{rev.dateLabel}</span>
              </div>

              {/* Review Headline & Quote */}
              <div className="space-y-1.5">
                <h3 className="font-bold text-sm text-[#0B1F3A] leading-snug">
                  "{rev.headline}"
                </h3>
                <p className="text-xs text-[#475569] leading-relaxed">{rev.comment}</p>
              </div>
            </div>

            {/* Attribution Footer (Unboxed clean metadata with typographic separators) */}
            <div className="pt-3 border-t border-[#E2E8F0] space-y-1 text-xs">
              <div className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
                <span>{rev.customerName}</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#00B67A] shrink-0" />
              </div>
              <div className="text-[11px] text-[#64748B]">
                <span>{rev.roleOrLocation}</span>
              </div>
              <div className="text-[11px] text-[#123B67] font-medium flex items-center gap-1 pt-0.5">
                <Ticket className="w-3 h-3 shrink-0" />
                <span className="truncate">{rev.eventPurchased}</span>
              </div>
            </div>
          </article>
        ))}
      </div>

      {/* Bottom Trust Assurance Banner */}
      <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 text-xs">
        <div className="space-y-1">
          <div className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#00B67A] shrink-0" />
            <span>100% Authentic E-Tickets</span>
          </div>
          <p className="text-[#64748B] leading-relaxed">
            Every ticket pass carries an official scannable barcode and public authenticity verification token.
          </p>
        </div>

        <div className="space-y-1">
          <div className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#123B67] shrink-0" />
            <span>Guaranteed Seated Together</span>
          </div>
          <p className="text-[#64748B] leading-relaxed">
            Our automatic seat allocation engine guarantees contiguous adjacent seats within your chosen grandstand block.
          </p>
        </div>

        <div className="space-y-1">
          <div className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-[#123B67] shrink-0" />
            <span>Encrypted Stripe Payments</span>
          </div>
          <p className="text-[#64748B] leading-relaxed">
            Protected 256-bit SSL payments via Stripe supporting international credit cards, Apple Pay, and Google Pay.
          </p>
        </div>

        <div className="space-y-1">
          <div className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
            <MessageCircle className="w-4 h-4 text-[#25D366] shrink-0" />
            <span>24/7 Live Concierge Support</span>
          </div>
          <p className="text-[#64748B] leading-relaxed">
            Instant human assistance for group bookings, VIP suites, and order support.{' '}
            <a
              href="https://wa.me/971588967713"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0B1F3A] font-semibold underline hover:text-[#123B67]"
            >
              Need support? Chat with us
            </a>
            .
          </p>
        </div>
      </div>
    </section>
  );
};
