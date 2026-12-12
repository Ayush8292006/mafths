import React from 'react';
import { CheckCircle2, Circle, Clock, XCircle } from 'lucide-react';

const fmt = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};

/** Flipkart-style vertical tracker. `tracking` comes from GET /api/returns (server builds the steps and messages). */
export default function ReturnTimeline({ tracking }) {
  if (!tracking?.steps?.length) return null;
  const { steps } = tracking;
  return (
    <ol className="relative">
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        const Icon = s.failed ? XCircle : s.done ? CheckCircle2 : s.current ? Clock : Circle;
        const tone = s.failed ? 'text-red-600' : s.done ? 'text-green-600' : s.current ? 'text-amber-600' : 'text-gray-300';
        return (
          <li key={s.key} className="flex gap-3">
            <div className="flex flex-col items-center">
              <Icon className={`w-5 h-5 shrink-0 ${tone}`} />
              {!last && <div className={`w-0.5 flex-1 my-1 ${s.done && !s.failed ? 'bg-green-300' : 'bg-gray-200'}`} style={{ minHeight: 24 }} />}
            </div>
            <div className={`pb-4 ${last ? '' : ''}`}>
              <p className={`text-sm font-semibold ${s.done || s.current ? 'text-gray-900' : 'text-gray-400'}`}>
                {s.title}
                {s.at && <span className="ml-2 text-[11px] font-normal text-gray-500">{fmt(s.at)}</span>}
              </p>
              <p className={`text-xs ${s.done || s.current ? 'text-gray-600' : 'text-gray-400'}`}>{s.message}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
