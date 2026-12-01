import React from 'react';

export const TicketCardShimmer: React.FC<{ count?: number }> = ({ count = 3 }) => {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading tickets">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-xs flex flex-col md:flex-row"
        >
          {/* Left media column shimmer */}
          <div className="md:w-44 lg:w-52 shrink-0 min-h-[160px] mastro-shimmer border-b md:border-b-0 md:border-r border-[#E2E8F0]" />

          {/* Middle content column shimmer */}
          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="h-5 w-24 rounded-md mastro-shimmer" />
                <div className="h-5 w-28 rounded-md mastro-shimmer" />
              </div>
              <div className="h-6 w-3/5 rounded-md mastro-shimmer" />
              <div className="h-4 w-4/5 rounded-md mastro-shimmer" />
              <div className="space-y-1.5 pt-1">
                <div className="h-3.5 w-full rounded mastro-shimmer" />
                <div className="h-3.5 w-2/3 rounded mastro-shimmer" />
              </div>
            </div>

            {/* Feature tags shimmer */}
            <div className="flex flex-wrap gap-2 pt-3 border-t border-[#E2E8F0]">
              <div className="h-6 w-28 rounded-md mastro-shimmer" />
              <div className="h-6 w-32 rounded-md mastro-shimmer" />
              <div className="h-6 w-24 rounded-md mastro-shimmer" />
            </div>
          </div>

          {/* Right CTA & pricing column shimmer */}
          <div className="p-5 md:w-56 bg-[#F8FAFC] border-t md:border-t-0 md:border-l border-[#E2E8F0] flex flex-row md:flex-col items-center md:items-end justify-between md:justify-center gap-4">
            <div className="space-y-1.5 md:w-full flex flex-col md:items-end">
              <div className="h-3 w-16 rounded mastro-shimmer" />
              <div className="h-8 w-24 rounded-md mastro-shimmer" />
              <div className="h-2.5 w-28 rounded mastro-shimmer" />
            </div>
            <div className="h-10 w-36 md:w-full rounded-lg mastro-shimmer" />
          </div>
        </div>
      ))}
    </div>
  );
};

export const EventCardShimmer: React.FC<{ count?: number }> = ({ count = 3 }) => {
  return (
    <>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="bg-white rounded-xl overflow-hidden border border-[#E2E8F0] shadow-xs flex flex-col h-full"
          aria-busy="true"
        >
          <div className="relative aspect-[16/10] mastro-shimmer p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="h-6 w-24 rounded-md bg-white/40" />
              <div className="h-6 w-20 rounded-md bg-white/40" />
            </div>
            <div className="space-y-2">
              <div className="h-3 w-28 rounded bg-white/40" />
              <div className="h-6 w-3/4 rounded-md bg-white/50" />
            </div>
          </div>
          <div className="p-4 flex-1 flex flex-col justify-between bg-white space-y-3">
            <div className="h-4 w-3/5 rounded mastro-shimmer" />
            <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between">
              <div className="space-y-1.5">
                <div className="h-2.5 w-14 rounded mastro-shimmer" />
                <div className="h-5 w-20 rounded mastro-shimmer" />
              </div>
              <div className="h-9 w-28 rounded-lg mastro-shimmer" />
            </div>
          </div>
        </div>
      ))}
    </>
  );
};

export const HeroBannerShimmer: React.FC = () => {
  return (
    <div
      className="relative overflow-hidden bg-[#071629] text-white border-b border-[#163A63] min-h-[380px] sm:min-h-[440px] flex items-center"
      aria-busy="true"
      aria-label="Loading hero banner"
    >
      <div className="absolute inset-0 mastro-shimmer-navy opacity-80" />
      <div className="relative z-20 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 md:py-16">
        <div className="max-w-3xl mx-auto text-center flex flex-col items-center space-y-4">
          <div className="h-6 w-40 rounded-full bg-white/10" />
          <div className="h-12 sm:h-14 w-4/5 rounded-xl bg-white/15" />
          <div className="h-5 w-3/5 rounded-lg bg-white/10" />
          <div className="w-full max-w-2xl pt-2">
            <div className="h-14 w-full rounded-xl bg-white/15 border border-white/15" />
          </div>
          <div className="flex items-center gap-3 pt-2">
            <div className="h-11 w-40 rounded-xl bg-white/15" />
            <div className="h-11 w-32 rounded-xl bg-white/10" />
          </div>
        </div>
      </div>
    </div>
  );
};

export const OrderVerificationShimmer: React.FC = () => {
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 shadow-xs mb-6" aria-busy="true">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E2E8F0]">
        <div className="space-y-2.5 flex-1">
          <div className="h-5 w-44 rounded-md mastro-shimmer" />
          <div className="h-8 w-3/4 rounded-lg mastro-shimmer" />
          <div className="h-4 w-1/2 rounded mastro-shimmer" />
        </div>
        <div className="h-14 w-36 rounded-xl mastro-shimmer shrink-0" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6">
        <div className="h-20 rounded-xl mastro-shimmer" />
        <div className="h-20 rounded-xl mastro-shimmer" />
        <div className="h-20 rounded-xl mastro-shimmer" />
      </div>
    </div>
  );
};
