import React, { useState, useEffect, useMemo } from 'react';
import { ChevronDown, ArrowRight, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { useStore } from '../services/store';
import { HeroBannerShimmer } from './ShimmerSkeleton';

interface HeroProps {
  navigate: (path: string) => void;
  onSearch: (query: string) => void;
}

export const Hero: React.FC<HeroProps> = ({ navigate, onSearch }) => {
  const { events, heroBanners, isHeroLoading } = useStore();

  const [selectedEventSlug, setSelectedEventSlug] = useState<string>('');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [activeSlideIndex, setActiveSlideIndex] = useState<number>(0);
  const [isBannerImageLoaded, setIsBannerImageLoaded] = useState<boolean>(false);

  // Filter enabled hero banners within optional start/end visibility schedule, sorted by displayOrder
  const visibleBanners = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return heroBanners
      .filter((b) => {
        if (!b.enabled) return false;
        if (b.startDate && b.startDate > todayIso) return false;
        if (b.endDate && b.endDate < todayIso) return false;
        return true;
      })
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  }, [heroBanners]);

  useEffect(() => {
    if (visibleBanners.length > 0 && activeSlideIndex >= visibleBanners.length) {
      setActiveSlideIndex(0);
    }
  }, [visibleBanners.length, activeSlideIndex]);

  // Auto-advance carousel when multiple hero banners are configured
  useEffect(() => {
    if (visibleBanners.length <= 1) return;
    const timer = setInterval(() => {
      setActiveSlideIndex((prev) => (prev + 1) % visibleBanners.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [visibleBanners.length]);

  const activeBanner = visibleBanners[activeSlideIndex];

  useEffect(() => {
    setIsBannerImageLoaded(false);
  }, [activeBanner?.id, activeBanner?.desktopImage]);

  const associatedEvent = useMemo(() => {
    if (!activeBanner?.associatedEventId) return undefined;
    return events.find(
      (e) => e.id === activeBanner.associatedEventId || e.slug === activeBanner.associatedEventId
    );
  }, [activeBanner, events]);

  const handleBookingSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedEventSlug) {
      navigate(`/events/${selectedEventSlug}`);
      return;
    }
    if (searchKeyword.trim()) {
      onSearch(searchKeyword.trim());
      return;
    }
    navigate('/events');
  };

  const handleBannerCta = () => {
    if (activeBanner?.ctaDestination) {
      const dest = activeBanner.ctaDestination.trim();
      if (dest.startsWith('http://') || dest.startsWith('https://')) {
        window.location.href = dest;
        return;
      }
      navigate(dest);
      return;
    }
    if (associatedEvent) {
      navigate(`/events/${associatedEvent.slug}`);
      return;
    }
    navigate('/events');
  };

  if (isHeroLoading && visibleBanners.length === 0) {
    return <HeroBannerShimmer />;
  }

  // When no hero banners are configured in the Admin Panel, render only the clean search bar without dummy hero image or dummy hero copy
  if (!activeBanner) {
    return (
      <div className="relative bg-[#071629] text-white py-8 sm:py-10 overflow-hidden">
        <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8">
          <div className="w-full max-w-5xl mx-auto flex flex-col items-center">
            <form
              onSubmit={handleBookingSearch}
              className="w-full bg-white text-[#0B1F3A] rounded-2xl md:rounded-full shadow-2xl p-2 px-4 sm:px-6 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 border border-white/60"
            >
              {/* Column 1: Select Event */}
              <div className="flex-1 px-3 py-1.5 md:border-r border-gray-200">
                <label className="block text-[10px] font-sports font-extrabold text-[#0B1F3A] uppercase tracking-wider">
                  SELECT EVENT
                </label>
                <div className="relative mt-0.5">
                  <select
                    value={selectedEventSlug}
                    onChange={(e) => setSelectedEventSlug(e.target.value)}
                    className="w-full bg-transparent text-xs font-medium text-gray-800 focus:outline-none cursor-pointer appearance-none pr-5 truncate"
                  >
                    <option value="">
                      {events.length > 0 ? 'All Published Events' : 'No published events yet'}
                    </option>
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.slug}>
                        {ev.name} {ev.dates ? `(${ev.dates})` : ''}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              {/* Column 2: Search Keywords */}
              <div className="flex-1 px-3 py-1.5">
                <label className="block text-[10px] font-sports font-extrabold text-[#0B1F3A] uppercase tracking-wider">
                  SEARCH EVENTS, VENUES OR TICKETS
                </label>
                <div className="relative mt-0.5 flex items-center">
                  <Search className="w-3.5 h-3.5 text-gray-400 mr-2 shrink-0" />
                  <input
                    type="text"
                    value={searchKeyword}
                    onChange={(e) => setSearchKeyword(e.target.value)}
                    placeholder="Search events, venues, or tickets..."
                    className="w-full bg-transparent text-xs font-medium text-gray-800 placeholder-gray-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Search Action Button */}
              <button
                type="submit"
                className="bg-[#123B67] hover:bg-[#1D5288] text-white font-sports font-black text-sm uppercase tracking-wider px-8 sm:px-10 py-3.5 rounded-full transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer shrink-0"
              >
                <span>SEARCH</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-[540px] sm:min-h-[600px] lg:min-h-[640px] bg-[#071629] text-white flex flex-col justify-between overflow-hidden">
      {/* Independent Hero Banner Background Media Layer (Desktop & Mobile responsive images from Admin Panel) */}
      <div className="absolute inset-0 z-0">
        {activeBanner.desktopImage ? (
          <>
            {!isBannerImageLoaded && (
              <div className="absolute inset-0 mastro-shimmer-navy z-0" aria-hidden="true" />
            )}
            <picture>
              {activeBanner.mobileImage && (
                <source media="(max-width: 767px)" srcSet={activeBanner.mobileImage} />
              )}
              <img
                src={activeBanner.desktopImage}
                alt={activeBanner.title}
                referrerPolicy="no-referrer"
                onLoad={() => setIsBannerImageLoaded(true)}
                onError={() => setIsBannerImageLoaded(true)}
                className={`w-full h-full object-cover object-center transition-opacity duration-500 ease-in-out ${
                  isBannerImageLoaded ? 'opacity-100' : 'opacity-0'
                }`}
              />
            </picture>
          </>
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#071629] via-[#0B1F3A] to-[#123B67]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#071629] via-[#071629]/55 to-[#071629]/80" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#071629]/85 via-transparent to-[#071629]/65" />
      </div>

      {/* Main Hero Container */}
      <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-6 flex-1 flex flex-col justify-between">
        {/* Upper Floating Search Bar */}
        <div className="w-full max-w-5xl mx-auto flex flex-col items-center">
          <form
            onSubmit={handleBookingSearch}
            className="w-full bg-white text-[#0B1F3A] rounded-2xl md:rounded-full shadow-2xl p-2 px-4 sm:px-6 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 border border-white/60"
          >
            {/* Column 1: Select Event */}
            <div className="flex-1 px-3 py-1.5 md:border-r border-gray-200">
              <label className="block text-[10px] font-sports font-extrabold text-[#0B1F3A] uppercase tracking-wider">
                SELECT EVENT
              </label>
              <div className="relative mt-0.5">
                <select
                  value={selectedEventSlug}
                  onChange={(e) => setSelectedEventSlug(e.target.value)}
                  className="w-full bg-transparent text-xs font-medium text-gray-800 focus:outline-none cursor-pointer appearance-none pr-5 truncate"
                >
                  <option value="">
                    {events.length > 0 ? 'All Published Events' : 'No published events yet'}
                  </option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.slug}>
                      {ev.name} {ev.dates ? `(${ev.dates})` : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Column 2: Search Keywords */}
            <div className="flex-1 px-3 py-1.5">
              <label className="block text-[10px] font-sports font-extrabold text-[#0B1F3A] uppercase tracking-wider">
                SEARCH EVENTS, VENUES OR TICKETS
              </label>
              <div className="relative mt-0.5 flex items-center">
                <Search className="w-3.5 h-3.5 text-gray-400 mr-2 shrink-0" />
                <input
                  type="text"
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  placeholder="Search events, venues, or tickets..."
                  className="w-full bg-transparent text-xs font-medium text-gray-800 placeholder-gray-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Search Action Button */}
            <button
              type="submit"
              className="bg-[#123B67] hover:bg-[#1D5288] text-white font-sports font-black text-sm uppercase tracking-wider px-8 sm:px-10 py-3.5 rounded-full transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <span>SEARCH</span>
            </button>
          </form>
        </div>

        {/* Center Hero Headline & CTA (Strictly from Admin Panel Hero Banner) */}
        <div className="my-8 sm:my-10 flex flex-col md:flex-row items-start md:items-end justify-between gap-6">
          <div className="max-w-3xl">
            {activeBanner.subtitle && (
              <div className="inline-block px-3 py-1 mb-3 rounded bg-white/15 border border-white/25 backdrop-blur-xs text-[11px] font-bold uppercase tracking-widest text-sky-200">
                {activeBanner.subtitle}
              </div>
            )}
            {activeBanner.title && (
              <h1 className="font-sports font-black text-4xl sm:text-6xl lg:text-7xl text-white tracking-tight leading-[1.05] uppercase drop-shadow-md">
                {activeBanner.title}
              </h1>
            )}
            {activeBanner.promotionalText && (
              <p className="text-sm sm:text-base text-white/90 mt-2.5 font-sans drop-shadow max-w-2xl">
                {activeBanner.promotionalText}
              </p>
            )}
          </div>

          {activeBanner.ctaLabel && (
            <button
              onClick={handleBannerCta}
              className="bg-[#123B67] hover:bg-[#1D5288] text-white font-sports font-black text-base uppercase tracking-wider px-9 py-3.5 rounded-full shadow-2xl transition-all cursor-pointer flex items-center gap-2 shrink-0 hover:scale-105 active:scale-95"
            >
              <span>{activeBanner.ctaLabel}</span>
              <ArrowRight className="w-4 h-4 stroke-[3]" />
            </button>
          )}
        </div>

        {/* Hero Carousel Slide Controls (when multiple hero banners exist) */}
        {visibleBanners.length > 1 && (
          <div className="w-full pt-4 border-t border-white/20 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 overflow-x-auto pb-1 scrollbar-none">
              {visibleBanners.map((banner, idx) => {
                const isActive = activeSlideIndex === idx;
                return (
                  <button
                    key={banner.id}
                    type="button"
                    onClick={() => setActiveSlideIndex(idx)}
                    className={`relative pb-2.5 px-3 text-left whitespace-nowrap font-sports font-black text-xs uppercase tracking-wider transition-all cursor-pointer shrink-0 ${
                      isActive ? 'text-white' : 'text-white/55 hover:text-white'
                    }`}
                  >
                    <span>{banner.title}</span>
                    {isActive && (
                      <span className="absolute bottom-0 left-0 right-0 h-1 bg-white rounded-full shadow-[0_0_10px_rgba(255,255,255,0.9)]" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setActiveSlideIndex(
                    (prev) => (prev - 1 + visibleBanners.length) % visibleBanners.length
                  )
                }
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
                aria-label="Previous hero banner"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveSlideIndex((prev) => (prev + 1) % visibleBanners.length)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
                aria-label="Next hero banner"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

