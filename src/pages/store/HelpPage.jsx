import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Mail,
  Paperclip,
  X,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Send,
  Loader2,
} from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { api } from '../../lib/api';
import Seo from '../../components/ui/Seo';

const MAX_FILES = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

const ISSUE_TYPES = [
  'Order status / Delivery delay',
  'Order cancellation',
  'Return / Exchange request',
  'Refund & Payment issue',
  'MAFTH Coins & Offers',
  'Damaged / Wrong item received',
  'Seller / Product query',
  'Account restriction appeal',
];

const FAQS = [
  {
    q: 'How do I track or cancel an order?',
    a: 'Open My Orders (/orders) or Profile → My Orders and tap any order to see its live timeline. You can cancel an order while its status is Placed or Packed.',
  },
  {
    q: 'How do returns and exchanges work?',
    a: 'For Shipped or Delivered orders, tap "Request return" inside My Orders within 7 days of delivery. Doorstep reverse pickup is arranged at zero extra cost.',
  },
  {
    q: 'How do MAFTH Coins work?',
    a: '1 MAFTH Coin = ₹1 when redeeming at checkout (up to the configured cart cap). Coins are earned automatically once your order is delivered and the return window passes. Cancelled or returned orders reverse earned coins and refund redeemed ones.',
  },
  {
    q: 'What payment methods are accepted?',
    a: 'We support UPI / QR, Visa, MasterCard, RuPay, NetBanking, Cash on Delivery (where enabled), and MAFTH Coins.',
  },
  {
    q: 'How do independent sellers join MAFTH?',
    a: 'Visit "Sell on MAFTH" (/partner-with-us), verify your mobile via OTP and PAN via DigiLocker, choose 1–5 categories you want to sell in, and submit your application for Admin KYC review.',
  },
];

export default function HelpPage() {
  const [searchParams] = useSearchParams();
  const { user, isAuthenticated } = useAuthStore();
  const [settings, setSettings] = useState({ supportEmail: 'care@mafth.in' });
  const [orders, setOrders] = useState([]);
  useEffect(() => {
    api.get('/public-settings').then((s) => s && setSettings(s)).catch(() => {});
    if (isAuthenticated) api.get('/orders').then((o) => setOrders(o || [])).catch(() => {});
  }, [isAuthenticated]);

  const supportEmail = settings.supportEmail || 'care@mafth.in';
  const myOrders = orders.filter((o) => o.customerId === user?.id);

  const [openFaq, setOpenFaq] = useState(0);
  const [form, setForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    orderId: searchParams.get('order') || '',
    issueType: ISSUE_TYPES[0],
    message: '',
  });
  const [attachments, setAttachments] = useState([]);
  const [fileError, setFileError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedTicket, setSubmittedTicket] = useState(null);

  const handleFiles = (e) => {
    setFileError('');
    const chosen = Array.from(e.target.files || []);
    if (attachments.length + chosen.length > MAX_FILES) {
      setFileError(`You can attach up to ${MAX_FILES} files.`);
      return;
    }

    const valid = [];
    for (const file of chosen) {
      const okType = file.type.startsWith('image/') || file.type === 'application/pdf';
      if (!okType) {
        setFileError(`"${file.name}" is not supported. Only images and PDF files are allowed.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setFileError(`"${file.name}" exceeds the 5 MB limit.`);
        continue;
      }
      valid.push({
        name: file.name,
        size: file.size,
        type: file.type,
        preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
      });
    }
    setAttachments((prev) => [...prev, ...valid]);
    e.target.value = '';
  };

  const removeAttachment = (idx) => {
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.message.trim()) return;
    setSubmitting(true);
    try {
      const ticket = await api.post('/support', {
        name: form.name,
        email: form.email,
        subject: `${form.issueType}${form.orderId ? ` — ${form.orderId}` : ''}`,
        issueType: 'OTHER',
        message: form.message,
      });
      setSubmittedTicket(ticket);
      setForm((f) => ({ ...f, message: '' }));
      setAttachments([]);
    } catch (err) {
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  const mailtoSubject = encodeURIComponent(
    `[MAFTH Support] ${form.issueType}${form.orderId ? ` (Order ${form.orderId})` : ''}`
  );
  const mailtoBody = encodeURIComponent(
    `Name: ${form.name}\nOrder ID: ${form.orderId || 'N/A'}\n\n${form.message || 'Describe your issue here...'}`
  );
  const mailtoHref = `mailto:${supportEmail}?subject=${mailtoSubject}&body=${mailtoBody}`;

  return (
    <div className="bg-white min-h-screen py-6 sm:py-12">
      <Seo
        title="Help Centre — Email Support"
        description="Contact MAFTH customer support by email, attach order photos or invoices, and browse FAQs on orders, returns, and MAFTH Coins."
      />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-10">
        {/* Header */}
        <div className="text-center">
          <span className="inline-flex items-center gap-1.5 text-[11px] uppercase font-bold text-brand-700 bg-brand-50 px-3 py-1 rounded-full tracking-wider">
            <Mail className="w-3.5 h-3.5" /> Email-Only Customer Support
          </span>
          <h1 className="font-display text-2xl sm:text-4xl font-bold text-black mt-3">
            MAFTH Help Centre
          </h1>
          <p className="text-xs sm:text-sm text-grey-600 mt-2 max-w-lg mx-auto">
            Support is available by <strong>email only</strong> so every order query, attachment, and refund resolution has a clear written trail. We reply within 24 hours.
          </p>
        </div>

        {/* Contact Support Email Card */}
        <div className="p-5 sm:p-6 rounded-xl bg-brand-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="w-11 h-11 rounded-lg bg-marigold-400 text-black flex items-center justify-center flex-shrink-0">
              <Mail className="w-5 h-5" />
            </span>
            <div>
              <div className="text-[11px] uppercase tracking-wider font-bold text-marigold-300">Official Support Desk</div>
              <div className="font-display text-xl font-bold mt-0.5">{supportEmail}</div>
              <p className="text-xs text-white/75 mt-0.5">
                Support is available by email only · Average reply within 24 hours
              </p>
            </div>
          </div>
          <a href={`mailto:${supportEmail}`} className="btn-accent !rounded-full text-xs whitespace-nowrap self-start sm:self-auto">
            Email us directly <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Support Request Form with File Attachments */}
        <section className="border border-mist-300 rounded-xl p-5 sm:p-6 bg-mist-50/60">
          <h2 className="font-display text-xl font-bold text-black mb-1">Send a Support Email with Attachments</h2>
          <p className="text-xs text-grey-600 mb-5">
            Attach photos of damaged packaging, size tags, or PDF invoices (up to 3 files, 5 MB each).
          </p>

          {submittedTicket ? (
            <div className="p-6 rounded-xl bg-white border border-brand-200 text-center space-y-3">
              <CheckCircle2 className="w-10 h-10 text-brand-700 mx-auto" />
              <h3 className="font-display text-lg font-bold text-black">
                Ticket {submittedTicket.id} Created
              </h3>
              <p className="text-xs sm:text-sm text-grey-700">
                We&apos;ve emailed you a copy at <strong>{submittedTicket.email}</strong>. We reply within 24 hours.
              </p>
              <button
                type="button"
                onClick={() => setSubmittedTicket(null)}
                className="btn-primary text-xs"
              >
                Submit another request
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Your name *</span>
                <input
                  className="input mt-1"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Email address *</span>
                <input
                  className="input mt-1"
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Order ID (optional)</span>
                <select
                  className="input mt-1"
                  value={form.orderId}
                  onChange={(e) => setForm({ ...form, orderId: e.target.value })}
                >
                  <option value="">Not related to a specific order</option>
                  {myOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.id} — {o.product.slice(0, 36)} ({o.status})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Issue type *</span>
                <select
                  className="input mt-1"
                  value={form.issueType}
                  onChange={(e) => setForm({ ...form, issueType: e.target.value })}
                >
                  {ISSUE_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>

              <label className="block sm:col-span-2">
                <span className="text-xs font-semibold text-grey-700">Message *</span>
                <textarea
                  className="input mt-1 min-h-[100px]"
                  required
                  placeholder="Tell us what happened and how we can help…"
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                />
              </label>

              {/* File attachments */}
              <div className="sm:col-span-2 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-grey-700">
                    Attachments (Images / PDF · max 3 files, 5 MB each)
                  </span>
                  <span className="text-[11px] text-grey-500">{attachments.length}/{MAX_FILES}</span>
                </div>

                <label className="flex items-center justify-center gap-2 p-4 border-2 border-dashed border-mist-300 rounded-lg bg-white hover:border-brand-600 cursor-pointer text-xs text-grey-600 transition-colors">
                  <Paperclip className="w-4 h-4 text-brand-700" />
                  <span>Click to attach photos or PDF invoice</span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    multiple
                    disabled={attachments.length >= MAX_FILES}
                    onChange={handleFiles}
                    className="hidden"
                  />
                </label>

                {fileError && <p className="text-xs text-red-600">{fileError}</p>}

                {attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {attachments.map((file, idx) => (
                      <div key={idx} className="flex items-center gap-2 p-2 rounded-lg bg-white border border-mist-300 text-xs">
                        {file.preview ? (
                          <img src={file.preview} alt={file.name} className="w-10 h-10 rounded object-cover" />
                        ) : (
                          <span className="w-10 h-10 rounded bg-mist-100 flex items-center justify-center text-brand-700">
                            <FileText className="w-5 h-5" />
                          </span>
                        )}
                        <div className="max-w-[140px]">
                          <div className="font-semibold text-black truncate">{file.name}</div>
                          <div className="text-[10px] text-grey-500">{(file.size / 1024).toFixed(0)} KB</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeAttachment(idx)}
                          aria-label={`Remove ${file.name}`}
                          className="p-1 text-grey-400 hover:text-red-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-2">
                <a
                  href={mailtoHref}
                  className="btn-ghost text-xs"
                >
                  <Mail className="w-4 h-4" /> Send via my mail app
                </a>
                <button type="submit" disabled={submitting} className="btn-primary text-xs">
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {submitting ? 'Sending…' : 'Send Support Request'}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* FAQ Accordion */}
        <section className="space-y-3">
          <h2 className="font-display text-2xl font-bold text-black">Frequently Asked Questions</h2>
          <div className="divide-y divide-mist-200 border border-mist-300 rounded-xl bg-white overflow-hidden">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between text-left text-sm font-bold text-black hover:bg-mist-50 transition-colors"
                  >
                    <span>{item.q}</span>
                    {isOpen ? <ChevronUp className="w-4 h-4 text-brand-700 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-grey-400 flex-shrink-0" />}
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-xs sm:text-sm text-grey-600 leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
