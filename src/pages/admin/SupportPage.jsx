import React, { useState, useEffect } from 'react';
import { Mail, Paperclip, FileText, Send, X } from 'lucide-react';
import { api } from '../../lib/api';
import { PageHeader, Panel, StatusBadge, FilterTabs, NoAccess, shortDate, useActor, useCan } from '../../components/dashboard/ui';

const TABS = ['Open', 'In Progress', 'Resolved', 'All'];

export default function SupportPage() {
  const [tickets, setTickets] = useState([]);
  const loadTickets = () => api.get('/admin/support').then((r) => setTickets(r || [])).catch(() => {});
  useEffect(() => { loadTickets(); }, []);
  const setTicketStatus = () => {};
  const replyToTicket = async (id, reply, status = 'RESOLVED') => {
    await api.post(`/admin/support/${id}/reply`, { reply, status });
    loadTickets();
  };
  const actor = useActor();
  const can = useCan();
  const [tab, setTab] = useState('Open');
  const [selectedId, setSelectedId] = useState(null);
  const [replyText, setReplyText] = useState('');

  if (!can('support')) return <NoAccess module="Support" />;
  const canEdit = can('support', 'edit');
  const counts = Object.fromEntries(TABS.map((t) => [t, t === 'All' ? tickets.length : tickets.filter((x) => x.status === t).length]));
  const list = tickets.filter((t) => tab === 'All' || t.status === tab);
  const activeTicket = tickets.find((t) => t.id === selectedId);

  const handleSendReply = (e) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim()) return;
    replyToTicket(activeTicket.id, replyText, actor);
    setReplyText('');
  };

  return (
    <>
      <PageHeader title="Support Tickets (Email-Only)" subtitle="Inspect attachments, send simulated email replies, and resolve buyer issues." />
      <Panel title="Tickets" action={<FilterTabs options={TABS} value={tab} onChange={setTab} counts={counts} />}>
        <ul className="divide-y divide-mist-200 -my-2">
          {list.map((t) => (
            <li key={t.id} className="py-3 flex flex-col sm:flex-row sm:items-center gap-3">
              <button
                type="button"
                onClick={() => setSelectedId(t.id)}
                className="flex-1 min-w-0 text-left hover:opacity-80"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-grey-500">{t.id}</span>
                  <StatusBadge status={t.priority} />
                  {t.orderId && <span className="text-[11px] font-semibold text-brand-700">{t.orderId}</span>}
                  {t.attachments?.length > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-grey-600">
                      <Paperclip className="w-3 h-3" /> {t.attachments.length}
                    </span>
                  )}
                </div>
                <div className="text-sm font-semibold text-black mt-0.5">{t.subject}</div>
                <div className="text-xs text-grey-500">
                  {t.customer} {t.email ? `(${t.email})` : ''} · {shortDate(t.date)} · {(t.replies || []).length} replies
                </div>
              </button>
              <div className="flex items-center gap-2">
                <StatusBadge status={t.status} />
                <button type="button" onClick={() => setSelectedId(t.id)} className="btn-ghost !px-3 !py-1 text-xs">
                  Open
                </button>
                {canEdit && t.status !== 'Resolved' && (
                  <button onClick={() => setTicketStatus(t.id, 'Resolved', actor)} className="btn-primary !px-3 !py-1 text-xs">
                    Resolve
                  </button>
                )}
              </div>
            </li>
          ))}
          {list.length === 0 && <li className="py-10 text-center text-sm text-grey-500">All clear!</li>}
        </ul>
      </Panel>

      {/* Ticket Detail & Email Reply Drawer */}
      {activeTicket && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setSelectedId(null)} />
          <aside className="relative w-full max-w-lg bg-white h-full overflow-y-auto shadow-2xl flex flex-col">
            <div className="sticky top-0 bg-brand-900 text-white px-5 py-4 flex items-start justify-between">
              <div>
                <div className="text-[11px] text-marigold-300 font-bold">{activeTicket.id} · {activeTicket.issueType || 'Support'}</div>
                <div className="font-display text-lg font-bold">{activeTicket.subject}</div>
                <div className="text-xs text-white/75 mt-0.5">
                  {activeTicket.customer} {activeTicket.email ? `<${activeTicket.email}>` : ''}
                </div>
              </div>
              <button onClick={() => setSelectedId(null)} className="p-1.5 rounded hover:bg-white/10" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 flex-1 text-xs">
              <div className="flex items-center justify-between">
                <StatusBadge status={activeTicket.status} />
                {canEdit && (
                  <div className="flex gap-1.5">
                    {['Open', 'In Progress', 'Resolved'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setTicketStatus(activeTicket.id, st, actor)}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold border ${
                          activeTicket.status === st ? 'bg-brand-700 text-white border-brand-700' : 'border-mist-300 text-grey-700'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-lg bg-mist-50 border border-mist-200 space-y-2">
                <div className="text-[11px] font-bold uppercase text-grey-500">Customer Message</div>
                <p className="text-sm text-black leading-relaxed whitespace-pre-wrap">
                  {activeTicket.message || activeTicket.subject}
                </p>
                {activeTicket.orderId && (
                  <div className="text-[11px] text-brand-700 font-semibold">Order ID: {activeTicket.orderId}</div>
                )}
              </div>

              {/* Attachments */}
              {activeTicket.attachments?.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold uppercase text-grey-500 mb-2">
                    Attachments ({activeTicket.attachments.length})
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {activeTicket.attachments.map((att, i) => (
                      <div key={i} className="p-2 rounded-lg border border-mist-300 bg-white flex items-center gap-2">
                        {att.preview ? (
                          <img src={att.preview} alt={att.name} className="w-12 h-12 rounded object-cover flex-shrink-0" />
                        ) : (
                          <span className="w-12 h-12 rounded bg-mist-100 flex items-center justify-center text-brand-700 flex-shrink-0">
                            <FileText className="w-5 h-5" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-black truncate">{att.name}</div>
                          <div className="text-[10px] text-grey-500">{Math.round((att.size || 0) / 1024)} KB</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Email Reply History */}
              <div>
                <div className="text-[11px] font-bold uppercase text-grey-500 mb-2">
                  Email Replies ({(activeTicket.replies || []).length})
                </div>
                <div className="space-y-2">
                  {(activeTicket.replies || []).length === 0 ? (
                    <p className="text-grey-400 italic">No replies sent yet.</p>
                  ) : (
                    activeTicket.replies.map((r, i) => (
                      <div key={i} className="p-3 rounded-lg bg-brand-50 border border-brand-200">
                        <div className="flex items-center justify-between text-[11px] text-brand-800 font-semibold mb-1">
                          <span className="flex items-center gap-1"><Mail className="w-3 h-3" /> {r.by}</span>
                          <span>{shortDate(r.at)}</span>
                        </div>
                        <p className="text-xs text-black leading-relaxed">{r.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Simulated Email Reply Box */}
              {canEdit && (
                <form onSubmit={handleSendReply} className="pt-3 border-t border-mist-200 space-y-2">
                  <label className="text-[11px] font-bold uppercase text-grey-600 block">
                    Send simulated email reply
                  </label>
                  <textarea
                    className="input min-h-[80px] text-xs"
                    placeholder="Write your reply to the customer…"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    required
                  />
                  <button type="submit" className="btn-primary text-xs w-full">
                    <Send className="w-3.5 h-3.5" /> Send Email Reply
                  </button>
                </form>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
