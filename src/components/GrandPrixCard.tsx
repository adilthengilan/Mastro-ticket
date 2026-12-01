import React, { useState } from 'react';
import { GrandPrixEvent, EVENT_TYPE_LABELS } from '../types';
import { useStore } from '../services/store';
import { MapPin, Calendar } from 'lucide-react';

interface GrandPrixCardProps {
  event: GrandPrixEvent;
  onSelect: (slug: string) => void;
}

export const GrandPrixCard: React.FC<GrandPrixCardProps> = ({ event, onSelect }) => {
  const { formatPrice } = useStore();
  const [isImgLoaded, setIsImgLoaded] = useState(false);

  // Independent listing/thumbnail image priority (never forces hero banner)
  const cardImage = event.listingImage || event.thumbnailImage || event.banner || '';
  const venueLabel = event.venueName || event.circuit || '';
  const cityLabel = event.city || event.location || '';
  const categoryLabel =
    event.categoryName ||
    (event.eventType ? EVENT_TYPE_LABELS[event.eventType] : '') ||
    'Live Event';

  return (
    <div
      onClick={() => onSelect(event.slug)}
      className="group bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-xl overflow-hidden transition-all shadow-xs hover:shadow-md cursor-pointer flex flex-col justify-between"
    >
      {/* Top Image Section with overlay & badges */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0B1F3A]">
        {cardImage ? (
          <>
            {!isImgLoaded && (
              <div className="absolute inset-0 mastro-shimmer-navy" aria-hidden="true" />
            )}
            <img
              src={cardImage}
              alt={event.name}
              onLoad={() => setIsImgLoaded(true)}
              onError={() => setIsImgLoaded(true)}
              className={`w-full h-full object-cover object-center group-hover:scale-105 transition-all duration-500 ${
                isImgLoaded ? 'opacity-100' : 'opacity-0'
              }`}
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#071629] via-[#0B1F3A] to-[#123B67] p-4 text-center">
            <Calendar className="w-8 h-8 text-sky-300/70 mb-1.5" />
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-300">
              {categoryLabel}
            </span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

        {/* Top Row: Date & Category */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
          {event.dates && (
            <span className="bg-[#0B1F3A]/90 text-white font-mono text-[10px] font-bold px-2 py-0.5 rounded shadow-xs truncate">
              {event.dates.split(',')[0]}
            </span>
          )}
          <span className="bg-white/95 text-[#0B1F3A] font-sans text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded shadow-xs truncate">
            {categoryLabel}
          </span>
        </div>

        {/* Text over image bottom */}
        <div className="absolute bottom-2.5 left-3 right-3">
          <h3 className="font-sports font-bold text-xl text-white tracking-wide uppercase line-clamp-1 drop-shadow-xs">
            {event.name}
          </h3>
          {(event.subtitle || event.officialTitle || event.shortDescription) && (
            <p className="text-[11px] text-slate-200 mt-0.5 font-sans line-clamp-1">
              {event.subtitle || event.shortDescription || event.officialTitle}
            </p>
          )}
        </div>
      </div>

      {/* Card Lower White Area */}
      <div className="p-3.5 flex flex-col justify-between flex-1 bg-white">
        {/* Venue & Location Row */}
        <div className="flex items-center gap-2 mb-3">
          <div className="w-5 h-5 rounded-full bg-[#F5F7FA] border border-[#E2E8F0] flex items-center justify-center shrink-0 text-[#123B67]">
            <MapPin className="w-3 h-3 text-[#123B67]" />
          </div>
          <span className="text-xs font-medium text-[#475569] truncate">
            {[venueLabel, cityLabel, event.country].filter(Boolean).join(', ') || 'Location TBA'}
          </span>
        </div>

        {/* Price & Action Button Footer */}
        <div className="pt-2.5 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-[#64748B] block font-medium">
              From
            </span>
            <span className="text-base font-bold text-[#111827] font-mono tabular-nums leading-none">
              {formatPrice(event.startingPrice || 0)}
            </span>
          </div>

          <button
            onClick={(e) => {
              e.stopPropagation();
              onSelect(event.slug);
            }}
            className="px-4 py-1.5 bg-[#123B67] hover:bg-[#1D5288] text-white text-xs font-semibold uppercase tracking-wider rounded transition-colors cursor-pointer shadow-xs"
          >
            VIEW TICKETS
          </button>
        </div>
      </div>
    </div>
  );
};

