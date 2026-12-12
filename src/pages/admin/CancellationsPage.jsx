import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api';

export default function CancellationsPage() {
  const [stats, setStats] = useState({ byReason: [], byActor: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/admin/cancellations/stats')
      .then((d) => setStats(d || { byReason: [], byActor: [] }))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold text-gray-900">Cancellation Insights</h1>
      {loading ? (
        <p className="text-sm text-gray-500">Loading stats...</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white border rounded-xl p-5 space-y-2">
            <h2 className="text-sm font-bold text-gray-900">By Reason</h2>
            {stats.byReason.map((r, i) => (
              <div key={i} className="flex justify-between text-xs py-1 border-b last:border-0">
                <span>{r.reasonCode || 'UNSPECIFIED'}</span>
                <span className="font-bold">{r.count}</span>
              </div>
            ))}
          </div>
          <div className="bg-white border rounded-xl p-5 space-y-2">
            <h2 className="text-sm font-bold text-gray-900">By Actor</h2>
            {stats.byActor.map((a, i) => (
              <div key={i} className="flex justify-between text-xs py-1 border-b last:border-0">
                <span>{a.cancelledBy || 'UNKNOWN'}</span>
                <span className="font-bold">{a.count}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
