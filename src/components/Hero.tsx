import React, { useState, useEffect } from 'react';
import { ChevronDown, ArrowRight, Search } from 'lucide-react';
import { useStore } from '../services/store';

interface HeroProps {
  navigate: (path: string) => void;
  onSearch: (query: string) => void;
}

export const Hero: React.FC<HeroProps> = ({ navigate, onSearch }) => {
  const { events, tickets } = useStore();

  const [selectedEventSlug, setSelectedEventSlug] = useState<string>('');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [activeEventIndex, setActiveEventIndex] = useState<number>(0);

  useEffect(() => {
    if (events.length > 0 && activeEventIndex >= events.length) {
      setActiveEventIndex(0);
    }
  }, [events.length, activeEventIndex]);

  const activeEvent = events[activeEventIndex];

  const handleBookingSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedEventSlug) {
      navigate(`/races/${selectedEventSlug}`);
      return;
    }
    if (searchKeyword.trim()) {
      onSearch(searchKeyword.trim());
      return;
    }
    navigate('/races');
  };

  return (
    <div className="relative min-h-[540px] sm:min-h-[600px] lg:min-h-[640px] bg-[#071629] text-white flex flex-col justify-between overflow-hidden">
      {/* Background Media Layer */}
      <div className="absolute inset-0 z-0">
        {activeEvent?.banner ? (
          <img
            src={activeEvent.banner}
            alt={activeEvent.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center transition-all duration-700 ease-in-out"
          />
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
                      {ev.name} ({ev.dates})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Column 2: Search Keywords */}
            <div className="flex-1 px-3 py-1.5">
              <label className="block text-[10px] font-sports font-extrabold text-[#0B1F3A] uppercase tracking-wider">
                SEARCH TICKETS OR GRANDSTANDS
              </label>
              <div className="relative mt-0.5 flex items-center">
                <Search className="w-3.5 h-3.5 text-gray-400 mr-2 shrink-0" />
                <input
                  type="text"
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  placeholder={
                    tickets.length > 0
                      ? 'Search grandstands, circuits, or passes...'
                      : 'Search Formula 1 races & concerts...'
                  }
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

        {/* Center Hero Headline & CTA */}
        <div className="my-8 sm:my-10 flex flex-col md:flex-row items-start md:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <h1 className="font-sports font-black text-4xl sm:text-6xl lg:text-7xl text-white tracking-tight leading-[1.05] uppercase drop-shadow-md">
              {activeEvent ? activeEvent.name : 'FORMULA 1 RACE & CONCERT TICKETS'}
            </h1>
            <p className="text-sm sm:text-base text-white/90 mt-2 font-sans drop-shadow">
              {activeEvent
                ? `${activeEvent.circuit}, ${activeEvent.location} · ${activeEvent.dates}`
                : 'Trusted ticket seller platform for official Formula 1 grandstands, VIP hospitality, and post-race concerts with encrypted USD checkout.'}
            </p>
          </div>

          <button
            onClick={() => navigate(activeEvent ? `/races/${activeEvent.slug}` : '/races')}
            className="bg-[#123B67] hover:bg-[#1D5288] text-white font-sports font-black text-base uppercase tracking-wider px-9 py-3.5 rounded-full shadow-2xl transition-all cursor-pointer flex items-center gap-2 shrink-0 hover:scale-105 active:scale-95"
          >
            <span>{activeEvent ? 'BOOK NOW' : 'BROWSE EVENTS'}</span>
            <ArrowRight className="w-4 h-4 stroke-[3]" />
          </button>
        </div>

        {/* Dynamic Event Selector Strip (only rendered when multiple real events exist) */}
        {events.length > 1 && (
          <div className="w-full pt-4 border-t border-white/20">
            <div className="flex items-center gap-4 overflow-x-auto pb-2 scrollbar-none text-xs">
              {events.map((ev, idx) => {
                const isActive = activeEventIndex === idx;
                return (
                  <button
                    key={ev.id}
                    onClick={() => setActiveEventIndex(idx)}
                    className={`relative pb-3 px-3 text-center whitespace-nowrap font-sports font-black text-xs uppercase tracking-wider transition-all cursor-pointer flex flex-col items-center shrink-0 ${
                      isActive ? 'text-white' : 'text-white/60 hover:text-white'
                    }`}
                  >
                    <span>{ev.name}</span>
                    {isActive && (
                      <span className="absolute bottom-0 left-0 right-0 h-1 bg-white rounded-full shadow-[0_0_10px_rgba(255,255,255,0.9)]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
