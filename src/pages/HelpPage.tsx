import React, { useState } from 'react';
import { ShieldCheck, Mail, MapPin, ChevronDown, ChevronUp, CheckCircle2 } from 'lucide-react';

interface HelpPageProps {
  navigate: (path: string) => void;
}

export const HelpPage: React.FC<HelpPageProps> = ({ navigate }) => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contactSubject, setContactSubject] = useState('General Inquiry');
  const [contactMessage, setContactMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const faqs = [
    {
      q: 'How and when will I receive my event tickets?',
      a: 'All tickets issued by Mastrotickets are verified electronic passes delivered via Mobile Ticket Transfer or secure 2D barcoded e-tickets. Upon payment verification, your order confirmation and delivery instructions are sent to your email and accessible in your customer portal.'
    },
    {
      q: 'Can I book tickets as a guest without creating an account?',
      a: 'Yes. You can complete checkout as a guest using your email address and phone number. Your order confirmation and barcoded e-tickets are sent directly to your email, and you can link them to an account at any time.'
    },
    {
      q: 'What is included with multi-day passes and VIP hospitality packages?',
      a: 'Each ticket or hospitality package lists its exact session coverage, seating section, entry gates, and included benefits on the event detail page prior to checkout.'
    },
    {
      q: 'Are multiple seated tickets booked together guaranteed to be side-by-side?',
      a: 'Yes. When booking multiple seated or grandstand tickets in the same order, our inventory engine allocates adjacent seats together whenever available in your selected category.'
    },
    {
      q: 'What is the refund and cancellation policy?',
      a: 'In accordance with official event promoter regulations and consumer standards, confirmed tickets are non-cancellable except if the event is officially cancelled by the organizer. In the event of organizer cancellation, full refunds are returned to your original payment method via Stripe.'
    },
    {
      q: 'Which payment methods and currencies are accepted?',
      a: 'You can complete your order securely using Visa, Mastercard, Apple Pay, or Google Pay via Stripe encrypted checkout in USD ($) with instant confirmation.'
    }
  ];

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (contactMessage.trim()) {
      setSubmitted(true);
      setTimeout(() => setSubmitted(false), 5000);
      setContactMessage('');
    }
  };

  return (
    <div className="bg-[#F5F7FA] min-h-screen py-10 sm:py-16 text-[#111827]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Header */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1 bg-white border border-[#E2E8F0] rounded-full text-xs font-bold text-[#123B67] uppercase mb-3 shadow-2xs">
            <ShieldCheck className="w-3.5 h-3.5 text-[#15803D]" />
            <span>OFFICIAL TICKETING & HOSPITALITY · SUPPORT & FAQ</span>
          </div>
          <h1 className="font-sports font-black text-3xl sm:text-5xl text-[#0B1F3A] uppercase tracking-tight">
            How Can We <span className="text-[#123B67]">Assist You?</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] mt-2 max-w-lg mx-auto">
            Find answers regarding event seating, VIP hospitality packages, order verification, and digital e-ticket delivery.
          </p>
        </div>

        {/* FAQs Accordion */}
        <div className="space-y-2.5 mb-14">
          <h2 className="font-sports font-bold text-xl text-[#0B1F3A] uppercase tracking-wide mb-4">
            Frequently Asked Questions
          </h2>

          {faqs.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={idx}
                className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden transition-all shadow-2xs"
              >
                <button
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full p-4 sm:p-5 flex items-center justify-between text-left font-sports font-bold text-base text-[#0B1F3A] hover:text-[#123B67] transition-colors cursor-pointer"
                >
                  <span>{faq.q}</span>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-[#123B67] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#94A3B8] shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 text-xs text-[#64748B] leading-relaxed border-t border-slate-100 pt-3">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Concierge Desk Contact Form & Info */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 bg-white border border-[#E2E8F0] rounded-xl p-6 sm:p-8 shadow-xs">
          <div>
            <h3 className="font-sports font-black text-xl text-[#0B1F3A] uppercase tracking-wide mb-2">
              MastroTickets Concierge Desk
            </h3>
            <p className="text-xs text-[#64748B] mb-6 leading-relaxed">
              As a trusted event and sports ticket reseller, our dedicated customer concierge desk assists with seating allocations, VIP hospitality packages, corporate group bookings, and e-ticket delivery across all live events.
            </p>

            <div className="space-y-3 text-xs text-[#475569]">
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-[#123B67] shrink-0 mt-0.5" />
                <span>Trusted Event &amp; Sports Ticket Reseller</span>
              </div>
              <div className="flex items-center gap-3">
                <Mail className="w-4 h-4 text-[#123B67] shrink-0" />
                <span>concierge@mastrotickets.co</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href="https://www.instagram.com/mastrotickets"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F5F7FA] hover:bg-[#E2E8F0] border border-[#E2E8F0] text-[#0B1F3A] font-semibold text-xs transition-colors"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-3.5 h-3.5 text-[#E1306C]"
                    aria-hidden="true"
                  >
                    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                  </svg>
                  <span>Instagram: @mastrotickets</span>
                </a>
                <a
                  href="https://www.facebook.com/mastrotickets"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F5F7FA] hover:bg-[#E2E8F0] border border-[#E2E8F0] text-[#0B1F3A] font-semibold text-xs transition-colors"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="w-3.5 h-3.5 text-[#1877F2]"
                    aria-hidden="true"
                  >
                    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
                  </svg>
                  <span>Facebook: @mastrotickets</span>
                </a>
              </div>
              <div className="pt-2">
                <a
                  href={`https://wa.me/971588967713?text=${encodeURIComponent('Hello Mastrotickets Support! I need assistance with event tickets.')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#25D366] hover:bg-[#1EBE5D] text-white font-bold text-xs uppercase tracking-wider rounded-lg transition-all shadow-xs"
                >
                  <span>Need support? Chat with us</span>
                </a>
              </div>
            </div>
          </div>

          <div>
            <form onSubmit={handleContactSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-[#64748B] mb-1 font-medium">Inquiry Topic</label>
                <select
                  value={contactSubject}
                  onChange={(e) => setContactSubject(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-[#111827] focus:border-[#123B67] focus:outline-none cursor-pointer"
                >
                  <option value="General Inquiry">General Ticketing Inquiry</option>
                  <option value="Seating & Grandstands">Seating & Grandstand Allocations</option>
                  <option value="VIP Hospitality">VIP Suites & Hospitality Packages</option>
                  <option value="Concerts & Festivals">Concerts, Festivals & Live Shows</option>
                  <option value="Order & E-Ticket Delivery">Order & E-Ticket Delivery</option>
                </select>
              </div>

              <div>
                <label className="block text-[#64748B] mb-1 font-medium">Your Message</label>
                <textarea
                  rows={4}
                  required
                  placeholder="How can our ticketing concierge team help you today?..."
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-[#111827] focus:border-[#123B67] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B67] hover:bg-[#1D5288] text-white font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer text-xs shadow-xs"
              >
                Send Message to Concierge
              </button>

              {submitted && (
                <div className="p-2.5 bg-[#15803D]/10 border border-[#15803D]/20 rounded-lg text-xs text-[#15803D] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Message sent! Our concierge team will reply within 30 minutes.</span>
                </div>
              )}
            </form>
          </div>
        </div>

      </div>
    </div>
  );
};
