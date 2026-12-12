import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus, Trash2, X, KeyRound, Ban, CheckCircle2, Shield } from 'lucide-react';
import { api, normalizeStatus } from '../../lib/api';
import { useAuthStore } from '../../store/useAuthStore';
import { PageHeader, Panel, Table, Td, StatusBadge, Avatar, shortDate } from '../../components/dashboard/ui';

export default function TeamPage() {
  const currentUserId = useAuthStore((s) => s.user?.id);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [pwTarget, setPwTarget] = useState(null);
  const [newPw, setNewPw] = useState('');

  const loadTeam = async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await api.get('/admin/team');
      setMembers(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err?.message || 'Failed to load team');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTeam();
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await api.post('/admin/team', {
        name: form.name.trim(),
        email: form.email.trim(),
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        role: 'ADMIN',
        password: form.password,
      });
      setNotice(`Admin "${form.name.trim()}" created. Share the password you set with them.`);
      setForm({ name: '', email: '', phone: '', password: '' });
      setShowForm(false);
      await loadTeam();
    } catch (err) {
      setError(err?.message || 'Failed to create admin');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (m) => {
    setError('');
    setNotice('');
    const next = m.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await api.patch(`/admin/team/${m.id}`, { status: next });
      setNotice(`${m.name} has been ${next === 'SUSPENDED' ? 'deactivated' : 'reactivated'}.`);
      await loadTeam();
    } catch (err) {
      setError(err?.message || 'Failed to update status');
    }
  };

  const resetPw = async (e) => {
    e.preventDefault();
    const m = pwTarget;
    setError('');
    setNotice('');
    try {
      await api.patch(`/admin/team/${m.id}`, { newPassword: newPw });
      setNotice(`New password set for ${m.email}. Share it with them.`);
      setPwTarget(null);
      setNewPw('');
      await loadTeam();
    } catch (err) {
      setError(err?.message || 'Failed to reset password');
    }
  };

  const removeMember = async (m) => {
    setError('');
    setNotice('');
    try {
      await api.delete(`/admin/team/${m.id}`);
      setNotice(`${m.name} removed from team.`);
      await loadTeam();
    } catch (err) {
      setError(err?.message || 'Failed to remove member');
    }
  };

  return (
    <>
      <PageHeader
        title="Admin Team"
        subtitle="Only Super Admins can create Admin accounts. Manage permissions in Roles & Permissions."
        actions={
          <div className="flex items-center gap-2">
            <Link to="/super-admin/roles" className="btn-ghost text-xs">
              <Shield className="w-4 h-4" /> Permissions
            </Link>
            <button onClick={() => setShowForm(true)} className="btn-primary">
              <UserPlus className="w-4 h-4" /> Add admin
            </button>
          </div>
        }
      />

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-800">
          {notice}
        </div>
      )}

      {showForm && (
        <Panel
          title="New admin account"
          subtitle="Set the password here (8+ characters, with a letter and a number). The admin can change it later with Forgot password."
          className="mb-4"
          action={
            <button onClick={() => setShowForm(false)} className="p-1.5 rounded hover:bg-mist-100" aria-label="Close">
              <X className="w-4 h-4" />
            </button>
          }
        >
          <form onSubmit={submit} className="grid sm:grid-cols-5 gap-3 items-end">
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Full name *</span>
              <input className="input mt-1" required placeholder="e.g. Riya Verma" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Work email *</span>
              <input className="input mt-1" type="email" required placeholder="riya@mafth.in" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Phone (optional)</span>
              <input className="input mt-1" placeholder="+91 9876543210" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Password *</span>
              <input className="input mt-1" type="text" autoComplete="off" required minLength={8} pattern="(?=.*[A-Za-z])(?=.*\d).{8,}" title="8+ characters with a letter and a number" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </label>
            <button disabled={saving} className="btn-accent disabled:opacity-50">
              {saving ? 'Creating…' : 'Create admin'}
            </button>
          </form>
        </Panel>
      )}

      {pwTarget && (
        <Panel title={`Set new password for ${pwTarget.name}`} className="mb-4">
          <form onSubmit={resetPw} className="flex flex-wrap gap-2 items-center">
            <input className="input !w-64" type="text" autoComplete="off" required minLength={8} pattern="(?=.*[A-Za-z])(?=.*\d).{8,}" title="8+ characters with a letter and a number" placeholder="New password" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
            <button className="btn-primary">Save password</button>
            <button type="button" className="btn-ghost" onClick={() => setPwTarget(null)}>Cancel</button>
          </form>
        </Panel>
      )}

      <Panel title={`${members.length} team members`} bodyClass="p-0">
        {loading ? (
          <div className="p-8 text-center text-sm text-grey-500">Loading team…</div>
        ) : members.length === 0 ? (
          <div className="p-8 text-center text-sm text-grey-500">No admin members yet.</div>
        ) : (
          <Table columns={['Member', 'Role', 'Status', 'Last login', 'Actions']}>
            {members.map((m) => {
              const isSelf = m.id === currentUserId;
              const isSuper = m.role === 'SUPER_ADMIN';
              return (
                <tr key={m.id} className="hover:bg-mist-50">
                  <Td>
                    <div className="flex items-center gap-3">
                      <Avatar name={m.name} />
                      <div className="min-w-0">
                        <div className="font-semibold text-black truncate">
                          {m.name} {isSelf && <span className="text-[10px] text-brand-700">(You)</span>}
                        </div>
                        <div className="text-xs text-grey-500 truncate">{m.email}</div>
                      </div>
                    </div>
                  </Td>
                  <Td>
                    <span className="text-xs font-bold uppercase tracking-wider text-grey-700">
                      {isSuper ? 'Super Admin' : 'Admin'}
                    </span>
                    {m.mustChangePassword && (
                      <div className="text-[10px] text-amber-700 font-semibold">Pending password change</div>
                    )}
                  </Td>
                  <Td><StatusBadge status={normalizeStatus(m.status)} /></Td>
                  <Td className="text-xs text-grey-500">{m.lastLoginAt ? shortDate(m.lastLoginAt) : 'Never'}</Td>
                  <Td>
                    {isSuper || isSelf ? (
                      <span className="text-[11px] text-grey-400">Protected</span>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleStatus(m)}
                          className="btn-ghost !py-1 !px-2 text-xs whitespace-nowrap"
                          title={m.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
                        >
                          {m.status === 'ACTIVE' ? <Ban className="w-3.5 h-3.5 text-red-600" /> : <CheckCircle2 className="w-3.5 h-3.5 text-brand-700" />}
                          {m.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setPwTarget(m); setNewPw(''); }}
                          className="btn-ghost !py-1 !px-2 text-xs whitespace-nowrap"
                          title="Set a new password"
                        >
                          <KeyRound className="w-3.5 h-3.5" /> Reset PW
                        </button>
                        <button
                          type="button"
                          onClick={() => removeMember(m)}
                          className="btn-ghost !py-1 !px-2 text-xs text-red-600 hover:!border-red-500"
                          title="Remove admin"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </Td>
                </tr>
              );
            })}
          </Table>
        )}
      </Panel>
    </>
  );
}
