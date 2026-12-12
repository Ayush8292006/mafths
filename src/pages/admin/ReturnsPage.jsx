import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api';

export default function ReturnsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api.get('/admin/returns').then((d) => setRows(d || [])).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const [error, setError] = useState('');
  const [dest, setDest] = useState({}); // per-return override: '' = customer's choice, WALLET, SOURCE

  const decide = async (id, status, extra = {}) => {
    setError('');
    try {
      await api.post(`/admin/returns/${id}/decision`, { status, ...extra });
    } catch (e) {
      setError(e.message || 'Action failed');
    }
    load();
  };

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold text-gray-900">Returns Queue</h1>
      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}
      <div className="bg-white border rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-gray-50 border-b text-gray-600">
            <tr>
              <th className="p-3">ID</th>
              <th className="p-3">Order</th>
              <th className="p-3">Item</th>
              <th className="p-3">Reason</th>
              <th className="p-3">Refund to</th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {loading ? (
              <tr><td colSpan={7} className="p-6 text-center text-gray-500">Loading...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="p-6 text-center text-gray-500">No returns found.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id}>
                <td className="p-3 font-mono">#{r.id}</td>
                <td className="p-3 font-semibold">{r.orderNo}</td>
                <td className="p-3">{r.itemTitle} (x{r.quantity})</td>
                <td className="p-3">{r.reasonCode || r.reason}</td>
                <td className="p-3">{r.refundDestination === 'SOURCE' ? 'Original payment method' : 'MAFTH Wallet'}</td>
                <td className="p-3"><span className="px-2 py-0.5 rounded bg-gray-100 font-semibold">{r.status}</span></td>
                <td className="p-3 flex flex-wrap gap-2">
                  {r.status === 'REQUESTED' && (
                    <>
                      <button onClick={() => decide(r.id, 'APPROVED')} className="text-green-700 hover:underline">Approve</button>
                      <button onClick={() => decide(r.id, 'REJECTED', { note: window.prompt('Reason shown to the customer:', 'Item shows signs of use') || 'Return request was not approved' })} className="text-red-600 hover:underline">Reject</button>
                    </>
                  )}
                  {r.status === 'APPROVED' && (
                    <button onClick={() => decide(r.id, 'PICKUP_SCHEDULED', { pickupAwb: `AWB${Date.now()}` })} className="text-blue-700 hover:underline">Schedule Pickup</button>
                  )}
                  {(r.status === 'APPROVED' || r.status === 'PICKUP_SCHEDULED') && (
                    <>
                      {r.paymentMethod === 'ONLINE' && (
                        <select
                          value={dest[r.id] || ''}
                          onChange={(e) => setDest((d) => ({ ...d, [r.id]: e.target.value }))}
                          className="border rounded p-1 text-xs"
                          title="Where to send the refund"
                        >
                          <option value="">Customer's choice</option>
                          <option value="SOURCE">Send to original payment method</option>
                          <option value="WALLET">Send to MAFTH Wallet</option>
                        </select>
                      )}
                      <button
                        onClick={() => decide(r.id, 'PICKED_UP', dest[r.id] ? { refundDestination: dest[r.id] } : {})}
                        className="text-brand-700 font-semibold hover:underline"
                        title="Marks the item as picked up and starts the refund"
                      >
                        Mark Picked Up &amp; Refund (1 click)
                      </button>
                    </>
                  )}
                  {r.status === 'REFUNDED' && !r.receivedAt && (
                    <button onClick={() => decide(r.id, 'RECEIVED', { qcStatus: 'PASSED', resellable: true })} className="text-gray-700 hover:underline" title="Item reached the warehouse: restock it">
                      Mark Received at Warehouse
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
