import React, { useMemo } from 'react';
import { Mail, Phone, MapPin, ArrowUp } from 'lucide-react';
import { useStore } from '../services/store';
import { EVENT_TYPE_LABELS, EventTypeKind } from '../types';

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
              Official ticketing and live event hospitality platform headquartered in Budapest, Hungary for motorsports, concerts, music festivals, sports championships, and VIP hospitality packages.
            </p>

            <div className="pt-1 text-xs text-[#94A3B8] space-y-2">
              <p className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                <span>Budapest, Hungary (Corporate Office)</span>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                <span>concierge@mastrotickets.co</span>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                <span>+36 1 550 7400 (Mon–Sun 09:00–20:00 CET)</span>
              </p>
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
            © {new Date().getFullYear()} Mastrotickets · Official Live Event & Hospitality Ticketing. All rights reserved.
          </p>

          <p className="text-[11px] max-w-xl text-center md:text-right leading-relaxed">
            Mastrotickets is headquartered in Budapest, Hungary and issues verified digital passes for motorsports, concerts, festivals, sports events, and VIP hospitality experiences.
          </p>
        </div>

      </div>

      {/* Circular Back-to-Top Button matching Reference */}
      <button
        onClick={scrollToTop}
        className="fixed bottom-6 right-6 w-10 h-10 rounded-full bg-white text-[#0B1F3A] hover:bg-slate-100 shadow-lg border border-[#E2E8F0] flex items-center justify-center cursor-pointer transition-transform hover:scale-105 active:scale-95 z-40"
        title="Scroll to Top"
      >
        <ArrowUp className="w-4 h-4 stroke-[2.5]" />
      </button>
    </footer>
  );
};
