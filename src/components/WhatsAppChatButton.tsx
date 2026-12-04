import React, { useState } from 'react';
import { X } from 'lucide-react';

const WHATSAPP_NUMBER_DIGITS = '971588967713';

export const WhatsAppChatButton: React.FC = () => {
  const [showNotification, setShowNotification] = useState(true);

  const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER_DIGITS}?text=${encodeURIComponent(
    'Hello Mastrotickets! I need support with event tickets.'
  )}`;

  return (
    <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3">
      {/* Notification Callout Bubble */}
      {showNotification && (
        <div className="relative flex items-center bg-white border border-[#E2E8F0] rounded-2xl shadow-lg pl-3.5 pr-2 py-2.5 text-xs text-[#0B1F3A] animate-fade-in">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5 pr-1 hover:opacity-90 transition-opacity"
          >
            <span className="w-2 h-2 rounded-full bg-[#25D366] shrink-0 animate-pulse" />
            <div className="leading-tight">
              <span className="block font-bold text-[#0B1F3A] text-xs">Need support?</span>
              <span className="block text-[11px] text-[#15803D] font-semibold">Chat with us</span>
            </div>
          </a>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowNotification(false);
            }}
            className="ml-1 p-1 text-[#94A3B8] hover:text-[#0B1F3A] rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* WhatsApp Icon Button with Notification Badge */}
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Need support? Chat with us on WhatsApp"
        title="Need support? Chat with us"
        className="relative w-14 h-14 rounded-full bg-[#25D366] hover:bg-[#1EBE5D] text-white shadow-xl flex items-center justify-center transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer"
      >
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className="w-7 h-7 text-white"
          aria-hidden="true"
        >
          <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.77-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.299.045-.677.063-1.092-.069-.252-.08-.575-.187-.988-.365-1.739-.751-2.874-2.502-2.961-2.617-.087-.116-.708-.94-.708-1.793s.448-1.273.607-1.446c.159-.173.346-.217.462-.217l.332.006c.106.005.249-.04.39.298.144.347.491 1.2.534 1.287.043.087.072.188.014.304-.058.116-.087.188-.173.289l-.26.304c-.087.086-.177.18-.076.354.101.174.449.741.964 1.201.662.591 1.221.774 1.394.86s.274.072.376-.043c.101-.116.433-.506.549-.68.116-.173.231-.145.39-.087s1.011.477 1.184.564.289.13.332.202c.045.072.045.419-.1.824zM12 2C6.486 2 2 6.486 2 12c0 1.766.463 3.425 1.274 4.868L2 22l5.263-1.237C8.665 21.55 10.281 22 12 22c5.514 0 10-4.486 10-10S17.514 2 12 2z" />
        </svg>

        {/* Unread Notification Badge */}
        <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#E11D48] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white shadow-xs">
          1
        </span>
      </a>
    </div>
  );
};
