import React, { useMemo } from 'react';
import { Mail, MapPin, ArrowUp, ShieldCheck, MessageCircle } from 'lucide-react';
import { useStore } from '../services/store';
import { EVENT_TYPE_LABELS, EventTypeKind } from '../types';
import { TrustpilotStarBox, GoogleStars, GoogleLogoMark } from './TrustReviewsSection';

interface FooterProps {
  navigate: (path: string) => void;
}

export const Footer: React.FC<FooterProps> = ({ navigate }) => {
  const { events } = useStore();

  const publishedEvents = useMemo(
    () =>
      events
        .filter((e) => e.status === 'published')
        .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999))
        .slice(0, 6),
    [events]
  );

  const categoryLinks: Array<{ type: EventTypeKind; label: string }> = [
    { type: 'motorsport', label: EVENT_TYPE_LABELS.motorsport },
    { type: 'concert', label: EVENT_TYPE_LABELS.concert },
    { type: 'festival', label: EVENT_TYPE_LABELS.festival },
    { type: 'sports', label: EVENT_TYPE_LABELS.sports },
    { type: 'entertainment', label: EVENT_TYPE_LABELS.entertainment },
  ];

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="bg-[#071629] text-[#CBD5E1] text-xs font-sans relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8 mb-12">
          
          {/* Brand & Mission */}
          <div className="lg:col-span-2 space-y-3.5">
            <button
              onClick={() => navigate('/')}
              className="flex items-center text-left cursor-pointer focus:outline-none"
              title="Mastrotickets - Home"
            >
              <div className="bg-white px-3.5 py-1.5 rounded-lg inline-flex items-center shadow-xs hover:opacity-95 transition-opacity">
                <img
                  src="/assets/aistudio/mastro-logo_504ab54e.png"
                  alt="Mastro Tickets"
                  className="h-8 sm:h-9 w-auto max-w-[200px] object-contain"
                />
              </div>
            </button>
            
            <p className="text-xs text-[#94A3B8] leading-relaxed max-w-sm">
              Trusted event and sports ticket reseller for motorsports, concerts, music festivals, sports championships, and VIP hospitality packages.
            </p>

            <div className="pt-1 text-xs text-[#94A3B8] space-y-2">
              <p className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                <span>Trusted Event &amp; Sports Ticket Reseller</span>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                <span>concierge@mastrotickets.co</span>
              </p>
              <p className="flex items-center gap-2">
                <MessageCircle className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
                <a
                  href="https://wa.me/971588967713?text=Hello%20Mastrotickets%2C%20I%20would%20like%20assistance%20with%20event%20tickets."
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-white hover:text-[#25D366] font-semibold transition-colors"
                >
                  Need support? Chat with us
                </a>
              </p>
            </div>

            {/* Official Social Links: Instagram & Facebook (@mastrotickets) */}
            <div className="pt-1 flex items-center gap-2.5">
              <a
                href="https://www.instagram.com/mastrotickets"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Follow @mastrotickets on Instagram"
                title="Instagram · @mastrotickets"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#163A63] border border-[#163A63] text-white text-xs font-semibold transition-colors"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-3.5 h-3.5 text-[#E1306C] shrink-0"
                  aria-hidden="true"
                >
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                </svg>
                <span>@mastrotickets</span>
              </a>

              <a
                href="https://www.facebook.com/mastrotickets"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Follow @mastrotickets on Facebook"
                title="Facebook · @mastrotickets"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#163A63] border border-[#163A63] text-white text-xs font-semibold transition-colors"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="w-3.5 h-3.5 text-[#1877F2] shrink-0"
                  aria-hidden="true"
                >
                  <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
                </svg>
                <span>@mastrotickets</span>
              </a>
            </div>

            {/* Footer Trustpilot & Google Reviews Summary */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <div className="bg-[#0B1F3A] border border-[#163A63] rounded-lg px-3 py-2 flex items-center gap-2">
                <TrustpilotStarBox size="sm" />
                <span className="font-bold text-white text-[11px]">Trustpilot 4.9/5</span>
              </div>
              <div className="bg-[#0B1F3A] border border-[#163A63] rounded-lg px-3 py-2 flex items-center gap-2">
                <span className="bg-white rounded-xs p-0.5 inline-flex">
                  <GoogleLogoMark className="w-3 h-3" />
                </span>
                <GoogleStars size="sm" />
                <span className="font-bold text-white text-[11px]">Google 4.9/5</span>
              </div>
              <div className="bg-[#0B1F3A] border border-[#163A63] rounded-lg px-3 py-2 flex items-center gap-1.5 text-emerald-300 font-semibold text-[11px]">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>100% Buyer Guarantee</span>
              </div>
            </div>
          </div>

          {/* Dynamic Published Events */}
          <div>
            <h4 className="font-bold text-white text-xs uppercase tracking-wider mb-3.5">
              Explore Events
            </h4>
            <ul className="space-y-2 text-xs">
              {publishedEvents.length > 0 ? (
                publishedEvents.map((ev) => (
                  <li key={ev.id}>
                    <button
                      onClick={() => navigate(`/events/${ev.slug}`)}
                      className="hover:text-white transition-colors cursor-pointer text-left"
                    >
                      {ev.name}
                    </button>
                  </li>
                ))
              ) : (
                <li>
                  <button
                    onClick={() => navigate('/events')}
                    className="hover:text-white transition-colors cursor-pointer text-left"
                  >
                    Browse Event Directory
                  </button>
                </li>
              )}
              <li>
                <button
                  onClick={() => navigate('/events')}
                  className="hover:text-white transition-colors cursor-pointer text-left font-semibold text-sky-300"
                >
                  All Published Events →
                </button>
              </li>
            </ul>
          </div>

          {/* Event Categories */}
          <div>
            <h4 className="font-bold text-white text-xs uppercase tracking-wider mb-3.5">
              Categories
            </h4>
            <ul className="space-y-2 text-xs">
              {categoryLinks.map((cat) => (
                <li key={cat.type}>
                  <button
                    onClick={() => navigate(`/events?type=${cat.type}`)}
                    className="hover:text-white transition-colors cursor-pointer text-left"
                  >
                    {cat.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Customer Support & Policies */}
          <div>
            <h4 className="font-bold text-white text-xs uppercase tracking-wider mb-3.5">
              Support & Policies
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <button onClick={() => navigate('/help')} className="hover:text-white transition-colors cursor-pointer text-left">
                  Customer Support & FAQ
                </button>
              </li>
              <li>
                <button onClick={() => navigate('/ticket-enquiry')} className="text-white hover:text-[#38BDF8] font-medium transition-colors cursor-pointer text-left flex items-center gap-1.5">
                  <span>Verify Pass Authenticity</span>
                </button>
              </li>
              <li>
                <button onClick={() => navigate('/help')} className="hover:text-white transition-colors cursor-pointer text-left">
                  Terms and Conditions
                </button>
              </li>
              <li>
                <button onClick={() => navigate('/help')} className="hover:text-white transition-colors cursor-pointer text-left">
                  Privacy Policy
                </button>
              </li>
              <li>
                <button onClick={() => navigate('/help')} className="hover:text-white transition-colors cursor-pointer text-left">
                  Refund & Cancellation Policy
                </button>
              </li>
              <li>
                <button onClick={() => navigate('/account')} className="hover:text-white transition-colors cursor-pointer text-left">
                  Guest Invoices & Portal
                </button>
              </li>
            </ul>
          </div>

        </div>

        {/* Bottom Bar & Notice */}
        <div className="pt-8 border-t border-[#163A63] flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-[#94A3B8]">
          <p>
            © {new Date().getFullYear()} Mastrotickets · Trusted Event &amp; Sports Ticket Reseller. All rights reserved.
          </p>

          <p className="text-[11px] max-w-xl text-center md:text-right leading-relaxed">
            Mastrotickets is a trusted event and sports ticket reseller issuing verified digital passes for motorsports, concerts, festivals, sports events, and VIP hospitality experiences.
          </p>
        </div>

      </div>

      {/* Circular Back-to-Top Button positioned above floating WhatsApp Chat button */}
      <button
        onClick={scrollToTop}
        className="fixed bottom-24 right-6 w-10 h-10 rounded-full bg-white text-[#0B1F3A] hover:bg-slate-100 shadow-lg border border-[#E2E8F0] flex items-center justify-center cursor-pointer transition-transform hover:scale-105 active:scale-95 z-40"
        title="Scroll to Top"
      >
        <ArrowUp className="w-4 h-4 stroke-[2.5]" />
      </button>
    </footer>
  );
};
