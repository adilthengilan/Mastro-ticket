import React, { useMemo } from 'react';
import { useStore } from '../services/store';
import { GrandPrixCard } from '../components/GrandPrixCard';
import { Hero } from '../components/Hero';
import { ScrollingTrustBanner } from '../components/ScrollingTrustBanner';
import { CustomerReviewsMarquee } from '../components/CustomerReviewsMarquee';
import { EVENT_TYPE_LABELS, EventTypeKind } from '../types';
import {
  ShieldCheck,
  CreditCard,
  Calendar,
  Ticket,
  ArrowRight,
  Smartphone,
} from 'lucide-react';

interface HomePageProps {
  navigate: (path: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ navigate }) => {
  const { events } = useStore();

  const publishedEvents = useMemo(
    () =>
      events
        .filter((e) => e.status === 'published')
        .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999)),
    [events]
  );

  const featuredEvents = useMemo(
    () => publishedEvents.filter((e) => e.featured),
    [publishedEvents]
  );

  const upcomingEvents = useMemo(() => {
    return [...publishedEvents].sort((a, b) => {
      if (a.startDate && b.startDate) return a.startDate.localeCompare(b.startDate);
      return 0;
    });
  }, [publishedEvents]);

  const motorsportEvents = useMemo(
    () =>
      publishedEvents.filter(
        (e) =>
          e.eventType === 'motorsport' ||
          (!e.eventType &&
            (e.name.toLowerCase().includes('grand prix') ||
              e.name.toLowerCase().includes('formula') ||
              e.name.toLowerCase().includes('f1')))
      ),
    [publishedEvents]
  );

  const concertEvents = useMemo(
    () =>
      publishedEvents.filter(
        (e) =>
          e.eventType === 'concert' ||
          e.categoryName?.toLowerCase().includes('concert')
      ),
    [publishedEvents]
  );

  const sportsEvents = useMemo(
    () =>
      publishedEvents.filter(
        (e) =>
          e.eventType === 'sports' ||
          e.categoryName?.toLowerCase().includes('sport')
      ),
    [publishedEvents]
  );

  const festivalEntertainmentEvents = useMemo(
    () =>
      publishedEvents.filter(
        (e) =>
          e.eventType === 'festival' ||
          e.eventType === 'entertainment' ||
          e.eventType === 'conference' ||
          e.eventType === 'exhibition' ||
          e.eventType === 'other'
      ),
    [publishedEvents]
  );

  const recentlyAddedEvents = useMemo(() => {
    return [...publishedEvents]
      .sort((a, b) => (b.createdAt || b.id).localeCompare(a.createdAt || a.id))
      .slice(0, 4);
  }, [publishedEvents]);

  const categoryQuickLinks: Array<{ type: EventTypeKind; label: string }> = [
    { type: 'motorsport', label: EVENT_TYPE_LABELS.motorsport },
    { type: 'concert', label: EVENT_TYPE_LABELS.concert },
    { type: 'festival', label: EVENT_TYPE_LABELS.festival },
    { type: 'sports', label: EVENT_TYPE_LABELS.sports },
    { type: 'entertainment', label: EVENT_TYPE_LABELS.entertainment },
    { type: 'conference', label: EVENT_TYPE_LABELS.conference },
  ];

  return (
    <div className="bg-[#FFFFFF] min-h-screen text-[#111827]">
      {/* 1. Independent Hero Banner Carousel */}
      <Hero
        navigate={navigate}
        onSearch={(query) => navigate(`/events?q=${encodeURIComponent(query)}`)}
      />

      {/* Trusted Marketplace Showcase Strip */}
      <ScrollingTrustBanner variant="showcase" navigate={navigate} />

      {/* Main Content Canvas */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-12 sm:space-y-16">
        {/* Category Quick Navigation Bar */}
        <section className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/events')}
              className="px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors"
            >
              All Events
            </button>
            {categoryQuickLinks.map((cat) => (
              <button
                key={cat.type}
                type="button"
                onClick={() => navigate(`/events?type=${cat.type}`)}
                className="px-3.5 py-1.5 rounded-lg bg-[#F5F7FA] hover:bg-[#E2E8F0] border border-[#E2E8F0] text-[#0B1F3A] text-xs font-semibold transition-colors cursor-pointer"
              >
                {cat.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => navigate('/events')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#123B67] hover:text-[#1D5288] transition-colors cursor-pointer"
          >
            <span>Full Directory</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>

        {/* SECTION 1: FEATURED EVENTS (if any events are marked featured) */}
        {featuredEvents.length > 0 && (
          <section>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <div className="text-[10px] font-bold text-[#163A63] uppercase tracking-wider mb-0.5">
                  CURATED HEADLINE EXPERIENCES
                </div>
                <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                  Featured Events
                </h2>
              </div>
              <button
                onClick={() => navigate('/events')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#123B67] hover:text-[#1D5288] transition-colors cursor-pointer"
              >
                <span>View All Featured</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {featuredEvents.slice(0, 8).map((event) => (
                <GrandPrixCard
                  key={event.id}
                  event={event}
                  onSelect={(slug) => navigate(`/events/${slug}`)}
                />
              ))}
            </div>
          </section>
        )}

        {/* SECTION 2: UPCOMING EVENTS */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div>
              <div className="text-[10px] font-bold text-[#163A63] uppercase tracking-wider mb-0.5">
                OFFICIAL TICKETS, PASSES & VIP HOSPITALITY
              </div>
              <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                Upcoming Events
              </h2>
            </div>

            <button
              onClick={() => navigate('/events')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#123B67] hover:text-[#1D5288] transition-colors cursor-pointer"
            >
              <span>View All Events</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {upcomingEvents.length === 0 ? (
            <div className="bg-[#F5F7FA] border border-[#E2E8F0] rounded-xl p-10 text-center">
              <Calendar className="w-8 h-8 text-[#123B67] mx-auto mb-2.5" />
              <h3 className="font-sports font-bold text-xl text-[#0B1F3A] uppercase">
                No Published Events Yet
              </h3>
              <p className="text-xs text-[#64748B] mt-1 max-w-md mx-auto font-sans">
                Events created and published in the Admin Panel will appear here automatically across their respective categories.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {upcomingEvents.slice(0, 8).map((event) => (
                <GrandPrixCard
                  key={event.id}
                  event={event}
                  onSelect={(slug) => navigate(`/events/${slug}`)}
                />
              ))}
            </div>
          )}
        </section>

        {/* SECTION 3: FORMULA 1 & MOTORSPORTS (shown dynamically when motorsport events exist) */}
        {motorsportEvents.length > 0 && (
          <section>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <div className="text-[10px] font-bold text-[#163A63] uppercase tracking-wider mb-0.5">
                  GRANDSTANDS, PADDOCK & RACE WEEKEND PASSES
                </div>
                <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                  Formula 1 & Motorsports
                </h2>
              </div>
              <button
                onClick={() => navigate('/events?type=motorsport')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#123B67] hover:text-[#1D5288] transition-colors cursor-pointer"
              >
                <span>Explore Motorsports</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {motorsportEvents.slice(0, 4).map((event) => (
                <GrandPrixCard
                  key={event.id}
                  event={event}
                  onSelect={(slug) => navigate(`/events/${slug}`)}
                />
              ))}
            </div>
          </section>
        )}

        {/* SECTION 4: CONCERTS & MUSIC (shown dynamically when concert events exist) */}
        {concertEvents.length > 0 && (
          <section id="concerts">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <div className="text-[10px] font-bold text-[#163A63] uppercase tracking-wider mb-0.5">
                  LIVE ARENA TOURS, STANDING, SEATED & VIP ACCESS
                </div>
                <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                  Concerts & Music
                </h2>
              </div>
              <button
                onClick={() => navigate('/events?type=concert')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#123B67] hover:text-[#1D5288] transition-colors cursor-pointer"
              >
                <span>Explore Concerts</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {concertEvents.slice(0, 4).map((event) => (
                <GrandPrixCard
                  key={event.id}
                  event={event}
                  onSelect={(slug) => navigate(`/events/${slug}`)}
                />
              ))}
            </div>
          </section>
        )}

        {/* SECTION 5: SPORTS EVENTS (shown dynamically when sports events exist) */}
        {sportsEvents.length > 0 && (
          <section>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <div className="text-[10px] font-bold text-[#163A63] uppercase tracking-wider mb-0.5">
                  CHAMPIONSHIPS, STADIUM SEATING & MATCH HOSPITALITY
                </div>
                <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                  Sports Events
                </h2>
              </div>
              <button
                onClick={() => navigate('/events?type=sports')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#123B67] hover:text-[#1D5288] transition-colors cursor-pointer"
              >
                <span>Explore Sports</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {sportsEvents.slice(0, 4).map((event) => (
                <GrandPrixCard
                  key={event.id}
                  event={event}
                  onSelect={(slug) => navigate(`/events/${slug}`)}
                />
              ))}
            </div>
          </section>
        )}

        {/* SECTION 6: FESTIVALS & ENTERTAINMENT (shown dynamically when festival/entertainment events exist) */}
        {festivalEntertainmentEvents.length > 0 && (
          <section>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <div className="text-[10px] font-bold text-[#163A63] uppercase tracking-wider mb-0.5">
                  MULTI-DAY FESTIVALS, SHOWS, CONFERENCES & EXPOS
                </div>
                <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                  Festivals & Entertainment
                </h2>
              </div>
              <button
                onClick={() => navigate('/events?type=festival')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#123B67] hover:text-[#1D5288] transition-colors cursor-pointer"
              >
                <span>Explore Festivals & Shows</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {festivalEntertainmentEvents.slice(0, 4).map((event) => (
                <GrandPrixCard
                  key={event.id}
                  event={event}
                  onSelect={(slug) => navigate(`/events/${slug}`)}
                />
              ))}
            </div>
          </section>
        )}

        {/* SECTION 7: RECENTLY ADDED EVENTS */}
        {recentlyAddedEvents.length > 1 && (
          <section>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <div className="text-[10px] font-bold text-[#163A63] uppercase tracking-wider mb-0.5">
                  LATEST ADDITIONS TO THE MARKETPLACE
                </div>
                <h2 className="font-sports font-black text-2xl sm:text-3xl text-[#0B1F3A] uppercase tracking-wide">
                  Recently Added Events
                </h2>
              </div>
              <button
                onClick={() => navigate('/events')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#123B67] hover:text-[#1D5288] transition-colors cursor-pointer"
              >
                <span>Browse All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {recentlyAddedEvents.map((event) => (
                <GrandPrixCard
                  key={event.id}
                  event={event}
                  onSelect={(slug) => navigate(`/events/${slug}`)}
                />
              ))}
            </div>
          </section>
        )}

        {/* SECTION 8: PROMOTIONAL BANNER */}
        <section className="bg-[#0B1F3A] rounded-xl overflow-hidden shadow-sm p-6 sm:p-8 text-white relative">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6 relative z-10">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-lg bg-[#163A63] border border-[#1D5288] flex items-center justify-center shrink-0 text-white shadow-xs">
                <Smartphone className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-sports font-black text-2xl sm:text-3xl tracking-wide uppercase leading-tight">
                  YOUR NEXT LIVE EXPERIENCE STARTS HERE
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-xl font-sans">
                  Discover official Formula 1 & motorsport weekends, stadium concerts, music festivals, international sports fixtures, and VIP hospitality packages with verified digital delivery.
                </p>
              </div>
            </div>

            <div className="shrink-0 flex items-center gap-3 w-full md:w-auto">
              <button
                onClick={() => navigate('/events')}
                className="w-full md:w-auto px-6 py-2.5 bg-white hover:bg-slate-100 text-[#0B1F3A] text-xs font-bold uppercase tracking-wider rounded transition-colors cursor-pointer shadow-xs text-center"
              >
                EXPLORE TICKETS
              </button>
            </div>
          </div>
        </section>

        {/* CUSTOMER REVIEWS */}
        <CustomerReviewsMarquee variant="section" />

        {/* PLATFORM BENEFITS */}
        <section id="premium" className="pt-8 border-t border-[#E2E8F0]">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="relative bg-white p-5 rounded-lg border border-[#E2E8F0] overflow-hidden">
              <span className="absolute right-3 top-2 text-5xl font-black text-[#F5F7FA] font-mono select-none pointer-events-none">
                01
              </span>
              <div className="w-10 h-10 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0] flex items-center justify-center text-[#123B67] mb-3 relative z-10">
                <Ticket className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-base text-[#111827] mb-1 font-sans">
                Multi-Category Ticket Access
              </h4>
              <p className="text-xs text-[#64748B] leading-relaxed font-sans">
                Formula 1 grandstands, concerts, music festivals, sports matches, and VIP hospitality suites managed in one unified platform.
              </p>
            </div>

            <div className="relative bg-white p-5 rounded-lg border border-[#E2E8F0] overflow-hidden">
              <span className="absolute right-3 top-2 text-5xl font-black text-[#F5F7FA] font-mono select-none pointer-events-none">
                02
              </span>
              <div className="w-10 h-10 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0] flex items-center justify-center text-[#123B67] mb-3 relative z-10">
                <CreditCard className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-base text-[#111827] mb-1 font-sans">
                Transparent & Secure Pricing
              </h4>
              <p className="text-xs text-[#64748B] leading-relaxed font-sans">
                Stripe 256-bit encrypted checkout in USD ($) with zero hidden handling fees and clear VAT breakdown.
              </p>
            </div>

            <div className="relative bg-white p-5 rounded-lg border border-[#E2E8F0] overflow-hidden">
              <span className="absolute right-3 top-2 text-5xl font-black text-[#F5F7FA] font-mono select-none pointer-events-none">
                03
              </span>
              <div className="w-10 h-10 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0] flex items-center justify-center text-[#123B67] mb-3 relative z-10">
                <Calendar className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-base text-[#111827] mb-1 font-sans">
                Flexible Pass & Package Options
              </h4>
              <p className="text-xs text-[#64748B] leading-relaxed font-sans">
                Pick single-day sessions, multi-day festival passes, seated sections, or full hospitality packages with fast guest checkout.
              </p>
            </div>

            <div className="relative bg-white p-5 rounded-lg border border-[#E2E8F0] overflow-hidden">
              <span className="absolute right-3 top-2 text-5xl font-black text-[#F5F7FA] font-mono select-none pointer-events-none">
                04
              </span>
              <div className="w-10 h-10 rounded-lg bg-[#F5F7FA] border border-[#E2E8F0] flex items-center justify-center text-[#123B67] mb-3 relative z-10">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-base text-[#111827] mb-1 font-sans">
                Verified Barcoded E-Tickets
              </h4>
              <p className="text-xs text-[#64748B] leading-relaxed font-sans">
                Authorized electronic entry passes with scannable 2D barcodes, mobile ticket transfer, and online pass authenticity verification.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

