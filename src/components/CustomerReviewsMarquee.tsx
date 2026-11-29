import React from 'react';
import { ShieldCheck, CheckCircle2 } from 'lucide-react';

export interface CustomerReviewItem {
  id: string;
  platform: 'google' | 'trustpilot';
  author: string;
  location: string;
  ticketPass: string;
  rating: number;
  dateLabel: string;
  comment: string;
}

export const GOOGLE_REVIEWS_LIST: CustomerReviewItem[] = [
  {
    id: 'gr-1',
    platform: 'google',
    author: 'Marcus Lindqvist',
    location: 'Stockholm, Sweden',
    ticketPass: 'Main Grandstand Covered · 3-Day Weekend',
    rating: 5,
    dateLabel: '2 days ago',
    comment:
      'Booked 4 Main Grandstand passes for the Abu Dhabi Grand Prix at Yas Marina Circuit. Instant e-ticket barcode confirmation and seats right opposite the pit lane and starting grid!'
  },
  {
    id: 'gr-2',
    platform: 'google',
    author: 'Elena Rostova',
    location: 'Vienna, Austria',
    ticketPass: 'North Grandstand Hairpin · Full Weekend Pass',
    rating: 5,
    dateLabel: '5 days ago',
    comment:
      'Smooth USD checkout via Stripe and zero hidden fees. The 2D barcode verified immediately on the Ticket Enquiry portal. Best Formula 1 ticket experience for Abu Dhabi.'
  },
  {
    id: 'gr-3',
    platform: 'google',
    author: 'Daniel Carter',
    location: 'London, United Kingdom',
    ticketPass: 'Yas Marina VIP Paddock Hospitality · 3-Day',
    rating: 5,
    dateLabel: '1 week ago',
    comment:
      'Concierge support helped us secure consecutive seats in West Grandstand for our corporate group heading to Yas Island. Official VAT invoice and printable passes arrived right away.'
  },
  {
    id: 'gr-4',
    platform: 'google',
    author: 'Sophie Van Der Berg',
    location: 'Amsterdam, Netherlands',
    ticketPass: 'Marina Grandstand · Sat & Sun Pass',
    rating: 5,
    dateLabel: '1 week ago',
    comment:
      'Fast guest checkout without needing to jump through hoops. We verified our ticket codes online in seconds. Cannot wait for race weekend and the after-race concerts at Yas Marina!'
  },
  {
    id: 'gr-5',
    platform: 'google',
    author: 'Lukas Novak',
    location: 'Prague, Czechia',
    ticketPass: 'South Grandstand + Yasalam After-Race Concert',
    rating: 5,
    dateLabel: '2 weeks ago',
    comment:
      'Clear sector views, transparent pricing, and immediate digital delivery. We added the Yasalam After-Race Concert Golden Circle passes at Etihad Park in the same order effortlessly.'
  },
  {
    id: 'gr-6',
    platform: 'google',
    author: 'Matteo Conti',
    location: 'Milan, Italy',
    ticketPass: 'Yas Suite Hospitality · Sunday Race Day',
    rating: 5,
    dateLabel: '3 weeks ago',
    comment:
      'Trusted ticket reseller with responsive live assistance. Every pass came with an individual scannable barcode and downloadable PDF for our trip to the Abu Dhabi Grand Prix.'
  }
];

export const TRUSTPILOT_REVIEWS_LIST: CustomerReviewItem[] = [
  {
    id: 'tp-1',
    platform: 'trustpilot',
    author: 'Oliver Bennett',
    location: 'Manchester, UK',
    ticketPass: 'West Grandstand Covered · 3-Day Weekend',
    rating: 5,
    dateLabel: 'Verified Order · 1 day ago',
    comment:
      '5 stars across the board! Ordered Abu Dhabi GP shaded grandstand seats and received our verified barcoded e-tickets with Etihad Park concert entry immediately after payment.'
  },
  {
    id: 'tp-2',
    platform: 'trustpilot',
    author: 'Hannah Schneider',
    location: 'Munich, Germany',
    ticketPass: 'North Straight Grandstand · 3-Day Pass',
    rating: 5,
    dateLabel: 'Verified Order · 3 days ago',
    comment:
      'Really impressed by how transparent MastroTickets is. Exact Yas Marina grandstand sector was listed clearly and customer support answered our Yas Island transfer questions in minutes.'
  },
  {
    id: 'tp-3',
    platform: 'trustpilot',
    author: 'Balázs Kovács',
    location: 'Budapest, Hungary',
    ticketPass: 'Marina Grandstand · Sunday Race + Concert',
    rating: 5,
    dateLabel: 'Verified Order · 6 days ago',
    comment:
      'Reliable Hungary-based platform for Abu Dhabi Grand Prix tickets. Checked my ticket authenticity code on the verification page and everything matched 100%. Highly recommended.'
  },
  {
    id: 'tp-4',
    platform: 'trustpilot',
    author: 'Claire Dubois',
    location: 'Lyon, France',
    ticketPass: 'South Club Grandstand · 3-Day Weekend',
    rating: 5,
    dateLabel: 'Verified Order · 1 week ago',
    comment:
      'Booked for my husband’s 40th birthday trip to the Abu Dhabi Grand Prix. Printable PDF passes look super clean and the seat guarantee kept our group together.'
  },
  {
    id: 'tp-5',
    platform: 'trustpilot',
    author: 'Liam O’Connor',
    location: 'Dublin, Ireland',
    ticketPass: 'Abu Dhabi Hill + Yasalam After-Race Concerts',
    rating: 5,
    dateLabel: 'Verified Order · 2 weeks ago',
    comment:
      'Quick 10-minute checkout lock held our tickets while we confirmed flights to Abu Dhabi. Instant order confirmation and genuine barcoded passes for both the race and concerts.'
  },
  {
    id: 'tp-6',
    platform: 'trustpilot',
    author: 'Katarina Horvat',
    location: 'Zagreb, Croatia',
    ticketPass: 'Main Grandstand Lounge · 3-Day',
    rating: 5,
    dateLabel: 'Verified Order · 2 weeks ago',
    comment:
      'First-class service from start to finish. No surprise booking charges at checkout and instant access to our Abu Dhabi GP e-tickets in the My Orders dashboard.'
  }
];

const GoogleLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
    />
  </svg>
);

const TrustpilotLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M12 2.25l2.92 6.08 6.7.92-4.88 4.68 1.2 6.66L12 17.4l-5.94 3.19 1.2-6.66-4.88-4.68 6.7-.92L12 2.25z"
      fill="#00B67A"
    />
    <path
      d="M16.17 16.32l-.44-2.4L12 17.4l4.17-1.08z"
      fill="#005128"
    />
  </svg>
);

const GoogleStars: React.FC<{ sizeClass?: string }> = ({ sizeClass = 'w-3 h-3' }) => (
  <div className="flex items-center gap-0.5" aria-label="5 out of 5 stars on Google Reviews">
    {[0, 1, 2, 3, 4].map((idx) => (
      <svg key={idx} className={`${sizeClass} text-amber-400`} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
      </svg>
    ))}
  </div>
);

const TrustpilotStars: React.FC<{ sizeClass?: string }> = ({ sizeClass = 'w-3 h-3' }) => (
  <div className="flex items-center gap-0.5" aria-label="5 out of 5 stars on Trustpilot">
    {[0, 1, 2, 3, 4].map((idx) => (
      <span
        key={idx}
        className="inline-flex items-center justify-center bg-[#00B67A] rounded-[2px] p-[1.5px]"
      >
        <svg className={`${sizeClass} text-white`} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
        </svg>
      </span>
    ))}
  </div>
);

interface CustomerReviewsMarqueeProps {
  variant?: 'hero' | 'section';
}

export const CustomerReviewsMarquee: React.FC<CustomerReviewsMarqueeProps> = ({
  variant = 'section'
}) => {
  const isHero = variant === 'hero';

  const renderReviewGroup = (
    items: CustomerReviewItem[],
    groupKey: string,
    isDuplicate: boolean
  ) => (
    <div
      key={groupKey}
      aria-hidden={isDuplicate ? 'true' : undefined}
      className="flex items-stretch gap-3 pr-3 shrink-0"
    >
      {items.map((review) => {
        const isGoogle = review.platform === 'google';

        if (isHero) {
          return (
            <article
              key={`${groupKey}-${review.id}`}
              className="w-[290px] sm:w-[330px] shrink-0 rounded-xl bg-[#0B1F3A]/90 border border-white/15 px-3.5 py-2.5 flex flex-col justify-between backdrop-blur-sm hover:border-white/30 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                      {isGoogle ? (
                        <GoogleLogoIcon className="w-3.5 h-3.5" />
                      ) : (
                        <TrustpilotLogoIcon className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <span className="text-[11px] font-bold text-white truncate">
                      {isGoogle ? 'Google Reviews' : 'Trustpilot Reviews'}
                    </span>
                  </div>
                  {isGoogle ? (
                    <GoogleStars sizeClass="w-2.5 h-2.5" />
                  ) : (
                    <TrustpilotStars sizeClass="w-2 h-2" />
                  )}
                </div>

                <p className="text-[11px] text-slate-200 leading-snug line-clamp-2 font-sans">
                  “{review.comment}”
                </p>
              </div>

              <div className="mt-2 pt-1.5 border-t border-white/10 flex items-center justify-between gap-2 text-[10px]">
                <span className="font-semibold text-white truncate">
                  {review.author} <span className="text-slate-400 font-normal">· {review.location}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-300 font-medium shrink-0">
                  <CheckCircle2 className="w-2.5 h-2.5" />
                  Verified
                </span>
              </div>
            </article>
          );
        }

        return (
          <article
            key={`${groupKey}-${review.id}`}
            className="w-[310px] sm:w-[360px] shrink-0 rounded-xl bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] shadow-xs p-4 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                      isGoogle
                        ? 'bg-[#F8FAFC] border-[#E2E8F0]'
                        : 'bg-[#00B67A]/10 border-[#00B67A]/30'
                    }`}
                  >
                    {isGoogle ? (
                      <GoogleLogoIcon className="w-4 h-4" />
                    ) : (
                      <TrustpilotLogoIcon className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#0B1F3A] leading-tight">
                      {isGoogle ? 'Google Reviews' : 'Trustpilot Reviews'}
                    </div>
                    <div className="text-[10px] text-[#64748B]">{review.dateLabel}</div>
                  </div>
                </div>

                {isGoogle ? (
                  <GoogleStars sizeClass="w-3.5 h-3.5" />
                ) : (
                  <TrustpilotStars sizeClass="w-2.5 h-2.5" />
                )}
              </div>

              <p className="text-xs text-[#1E293B] leading-relaxed font-sans mb-3">
                “{review.comment}”
              </p>
            </div>

            <div className="pt-2.5 border-t border-[#F1F5F9] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#0B1F3A] truncate">
                  {review.author}
                </div>
                <div className="text-[10px] text-[#64748B] truncate">
                  {review.ticketPass}
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-[#15803D] border border-emerald-200 text-[10px] font-semibold shrink-0">
                <CheckCircle2 className="w-3 h-3" />
                Verified Buyer
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );

  if (isHero) {
    return (
      <div
        role="region"
        aria-label="Reviews: Google Reviews and Trustpilot Reviews"
        className="mb-5 bg-[#071629]/85 backdrop-blur-md border border-white/15 rounded-xl p-3 sm:p-4 overflow-hidden"
      >
        {/* Top Summary Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/15">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#123B67] border border-white/20 flex items-center justify-center text-sky-300 shrink-0">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <span className="font-sports font-black text-sm sm:text-base uppercase tracking-wider text-white">
                Reviews
              </span>
              <span className="hidden sm:inline-block text-[11px] text-slate-300 ml-2">
                · Verified Abu Dhabi Grand Prix & After-Race Concert Buyers
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/10 border border-white/15 text-white font-semibold">
              <GoogleLogoIcon className="w-3.5 h-3.5" />
              <span>Google Reviews</span>
              <span className="text-amber-400 font-bold">4.9 ★</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#00B67A]/15 border border-[#00B67A]/35 text-white font-semibold">
              <TrustpilotLogoIcon className="w-3.5 h-3.5" />
              <span>Trustpilot Reviews</span>
              <span className="text-[#00B67A] font-bold">4.9 ★</span>
            </div>
          </div>
        </div>

        {/* Row 1: Google Reviews List — Scrolling Left to Right */}
        <div className="mastro-reviews-marquee-row relative overflow-hidden mb-2.5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-8 z-10 bg-gradient-to-r from-[#071629] to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-8 z-10 bg-gradient-to-l from-[#071629] to-transparent"
          />
          <div className="mastro-reviews-track-ltr">
            {renderReviewGroup(GOOGLE_REVIEWS_LIST, 'hero-google-primary', false)}
            {renderReviewGroup(GOOGLE_REVIEWS_LIST, 'hero-google-duplicate', true)}
          </div>
        </div>

        {/* Row 2: Trustpilot Reviews List — Scrolling Right to Left */}
        <div className="mastro-reviews-marquee-row relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-8 z-10 bg-gradient-to-r from-[#071629] to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-8 z-10 bg-gradient-to-l from-[#071629] to-transparent"
          />
          <div className="mastro-reviews-track-rtl">
            {renderReviewGroup(TRUSTPILOT_REVIEWS_LIST, 'hero-tp-primary', false)}
            {renderReviewGroup(TRUSTPILOT_REVIEWS_LIST, 'hero-tp-duplicate', true)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <section
      id="reviews"
      aria-label="Customer Reviews — Google Reviews and Trustpilot Reviews"
      className="pt-4"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <div className="text-[10px] font-bold text-[#163A63] uppercase tracking-wider mb-0.5">
            VERIFIED SPECTATOR FEEDBACK
          </div>
          <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
            Reviews · Google Reviews & Trustpilot Reviews
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
            <GoogleLogoIcon className="w-4 h-4" />
            <span className="text-xs font-bold text-[#0B1F3A]">Google Reviews</span>
            <GoogleStars sizeClass="w-3 h-3" />
            <span className="text-xs font-mono font-bold text-[#0B1F3A]">4.9/5</span>
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#00B67A]/10 border border-[#00B67A]/30">
            <TrustpilotLogoIcon className="w-4 h-4" />
            <span className="text-xs font-bold text-[#0B1F3A]">Trustpilot Reviews</span>
            <TrustpilotStars sizeClass="w-2.5 h-2.5" />
            <span className="text-xs font-mono font-bold text-[#0B1F3A]">4.9/5</span>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {/* Stream 1: Google Reviews List (Scrolling Left to Right) */}
        <div className="w-full max-w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl mx-auto bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5 sm:p-4 overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-3 px-1">
            <div className="flex items-center gap-2">
              <GoogleLogoIcon className="w-4 h-4" />
              <h3 className="font-sports font-extrabold text-base uppercase tracking-wide text-[#0B1F3A]">
                Google Reviews
              </h3>
              <GoogleStars sizeClass="w-3 h-3" />
            </div>
            <span className="text-[11px] font-medium text-[#64748B]">
              Verified Formula 1 & Concert Buyers
            </span>
          </div>

          <div className="mastro-reviews-marquee-row relative overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-10 z-10 bg-gradient-to-r from-[#F8FAFC] to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-10 z-10 bg-gradient-to-l from-[#F8FAFC] to-transparent"
            />
            <div className="mastro-reviews-track-ltr">
              {renderReviewGroup(GOOGLE_REVIEWS_LIST, 'sec-google-primary', false)}
              {renderReviewGroup(GOOGLE_REVIEWS_LIST, 'sec-google-duplicate', true)}
            </div>
          </div>
        </div>

        {/* Stream 2: Trustpilot Reviews List (Scrolling Right to Left) */}
        <div className="w-full max-w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl mx-auto bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5 sm:p-4 overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-3 px-1">
            <div className="flex items-center gap-2">
              <TrustpilotLogoIcon className="w-4 h-4" />
              <h3 className="font-sports font-extrabold text-base uppercase tracking-wide text-[#0B1F3A]">
                Trustpilot Reviews
              </h3>
              <TrustpilotStars sizeClass="w-2.5 h-2.5" />
            </div>
            <span className="text-[11px] font-medium text-[#64748B]">
              5-Star Customer Experience
            </span>
          </div>

          <div className="mastro-reviews-marquee-row relative overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-10 z-10 bg-gradient-to-r from-[#F8FAFC] to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-10 z-10 bg-gradient-to-l from-[#F8FAFC] to-transparent"
            />
            <div className="mastro-reviews-track-rtl">
              {renderReviewGroup(TRUSTPILOT_REVIEWS_LIST, 'sec-tp-primary', false)}
              {renderReviewGroup(TRUSTPILOT_REVIEWS_LIST, 'sec-tp-duplicate', true)}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
