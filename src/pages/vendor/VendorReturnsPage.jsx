import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api';

export default function VendorReturnsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/vendor/returns').then((d) => setRows(d || [])).catch(() => {}).finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold text-gray-900">Returns & Cancellations</h1>
      <div className="bg-white border rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-gray-50 border-b text-gray-600">
            <tr>
              <th className="p-3">Return ID</th>
              <th className="p-3">Sub-Order</th>
              <th className="p-3">Qty</th>
              <th className="p-3">Reason</th>
              <th className="p-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {loading ? (
              <tr><td colSpan={5} className="p-6 text-center text-gray-500">Loading...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="p-6 text-center text-gray-500">No returns for your store yet.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id}>
                <td className="p-3 font-mono">#{r.id}</td>
                <td className="p-3 font-semibold">{r.subNo || r.subOrderId}</td>
                <td className="p-3">{r.quantity}</td>
                <td className="p-3">{r.reasonCode || r.reason}</td>
                <td className="p-3"><span className="px-2 py-0.5 rounded bg-gray-100 font-semibold">{r.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
