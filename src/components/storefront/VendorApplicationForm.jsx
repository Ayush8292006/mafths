import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, ShieldCheck, Smartphone, X, Loader2, BadgeCheck, Tags } from 'lucide-react';
import { api } from '../../lib/api';
import CategoryMultiSelect from '../ui/CategoryMultiSelect';

/* ------------------------------------------------------------------
 * DEMO ONLY — replace these two functions with real APIs:
 *  - sendOtp / verifyOtp  → SMS provider (MSG91 / Twilio / Firebase Auth) via your backend
 *  - fetchPanFromDigiLocker → DigiLocker (MeitY) OAuth flow via an aggregator such as Setu / Surepass
 * ------------------------------------------------------------------ */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function sendOtp(phone) {
  await wait(700);
  return { ok: true, hint: '123456' };
}
async function verifyOtp(phone, otp) {
  await wait(500);
  return { ok: /^\d{6}$/.test(otp) }; // demo: any 6 digits work
}
async function fetchPanFromDigiLocker(ownerName) {
  await wait(1400);
  const letters = (ownerName || 'MAFTH VENDOR').replace(/[^A-Za-z]/g, '').toUpperCase().padEnd(5, 'X');
  return { ok: true, pan: `${letters.slice(0, 3)}P${letters[0]}${Math.floor(1000 + Math.random() * 8999)}K`, name: (ownerName || 'Vendor').toUpperCase() };
}

const GST_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export default function VendorApplicationForm({ onDone }) {
  const [departments, setDepartments] = useState([]);
  useEffect(() => {
    api.get('/catalog/categories').then((d) => setDepartments(d || [])).catch(() => {});
  }, []);
  const submitApplication = async (payload) => {
    return api.post('/vendor-applications', {
      businessName: payload.businessName,
      ownerName: payload.ownerName,
      email: payload.email,
      phone: payload.phone,
      password: payload.password || 'Vendor@12345',
      city: payload.city || 'Bengaluru',
      gstNumber: payload.gstNumber || undefined,
      panNumber: payload.panNumber || undefined,
      originStory: payload.originStory || undefined,
      categories: payload.categories || [],
    });
  };
  const [form, setForm] = useState({ business: '', owner: '', phone: '', email: '', password: '', city: '', department: departments[0]?.name || '', gst: '', skus: '' });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  // Email OTP
  const [otpState, setOtpState] = useState('idle'); // idle | sending | sent | verifying | verified
  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState('');
  const [previewOtp, setPreviewOtp] = useState('');
  const [timer, setTimer] = useState(0);

  // PAN Verification (DigiLocker)
  const [panNumber, setPanNumber] = useState('');
  const [panDoc, setPanDoc] = useState('');
  const [panChecked, setPanChecked] = useState(false);
  const [panVerifiedLive, setPanVerifiedLive] = useState(false);
  const [panVerifying, setPanVerifying] = useState(false);
  const [panError, setPanError] = useState('');
  const [panNotice, setPanNotice] = useState('');
  const panValid = /^[A-Z]{3}[PCHFATBLJG][A-Z][0-9]{4}[A-Z]$/.test(panNumber.toUpperCase());

  const handleVerifyPan = async () => {
    setPanError('');
    setPanNotice('');
    if (!form.owner.trim()) return setPanError('Please enter owner name (as on PAN) first.');
    if (!panValid) return setPanError('Invalid PAN format (e.g. ABCDE1234F, 4th letter must be P/C/H/F/A/T).');
    setPanVerifying(true);
    try {
      const res = await api.post('/vendor-applications/verify-pan', {
        panNumber: panNumber.toUpperCase(),
        ownerName: form.owner.trim(),
      });
      setPanChecked(true);
      setPanVerifiedLive(Boolean(res?.verified));
      if (!res?.verified && res?.message) setPanNotice(res.message);
    } catch (err) {
      setPanError(err?.message || 'PAN verification failed.');
    } finally {
      setPanVerifying(false);
    }
  };

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [allowedCategories, setAllowedCategories] = useState([]);

  useEffect(() => {
    if (timer <= 0) return;
    const t = setTimeout(() => setTimer(timer - 1), 1000);
    return () => clearTimeout(t);
  }, [timer]);

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email);
  const phoneOk = /^[6-9]\d{9}$/.test(form.phone);

  const handleSendOtp = async () => {
    setOtpError('');
    setPreviewOtp('');
    setOtpState('sending');
    try {
      const res = await api.post('/vendor-applications/send-otp', { email: form.email.trim() });
      if (res?.previewOtp) setPreviewOtp(res.previewOtp);
      setOtpState('sent');
      setTimer(30);
    } catch (err) {
      setOtpState('idle');
      setOtpError(err?.message || 'Could not send verification code.');
    }
  };

  const handleVerifyOtp = async () => {
    setOtpError('');
    setOtpState('verifying');
    try {
      await api.post('/vendor-applications/verify-otp', { email: form.email.trim(), otp });
      setOtpState('verified');
    } catch (err) {
      setOtpState('sent');
      setOtpError(err?.message || 'Invalid verification code.');
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (otpState !== 'verified') return setError('Please verify your email address with OTP.');
    if (!phoneOk) return setError('Please enter a valid 10-digit mobile number.');
    if (form.password.length < 8 || !/[a-zA-Z]/.test(form.password) || !/\d/.test(form.password)) {
      return setError('Password must be at least 8 characters with a letter and a number.');
    }
    if (!panValid || !panChecked) return setError('Please check/verify your PAN first.');
    if (allowedCategories.length < 1) return setError('Please select at least 1 category you want to sell in.');
    if (allowedCategories.length > 5) return setError('You can select up to 5 categories.');
    if (form.gst && !GST_RE.test(form.gst.toUpperCase())) return setError('GSTIN looks incorrect. Leave it blank if you don’t have one.');
    setSubmitting(true);
    try {
      const deptSlugs = [...new Set(allowedCategories.filter((c) => !c.isOther).map((c) => c.deptSlug || c.key))];
      const otherCats = allowedCategories.filter((c) => c.isOther).map((c) => c.subName);
      if (deptSlugs.length === 0 && departments[0]?.slug) deptSlugs.push(departments[0].slug);
      await submitApplication({
        businessName: form.business.trim(),
        ownerName: form.owner.trim(),
        email: form.email.trim(),
        phone: `+91${form.phone}`,
        password: form.password,
        city: form.city.trim(),
        gstNumber: form.gst.trim().toUpperCase(),
        panNumber: panNumber.trim().toUpperCase(),
        originStory: otherCats.length ? `Custom categories requested: ${otherCats.join(', ')}` : undefined,
        categories: deptSlugs,
      });
      onDone(form.business);
    } catch (err) {
      setError(err?.message || 'Failed to submit application. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} autoComplete="on" className="grid sm:grid-cols-2 gap-4">
      {[
        ['business', 'Business / brand name', 'text', 'organization'],
        ['owner', 'Owner name (as on PAN)', 'text', 'name'],
        ['city', 'City', 'text', 'address-level2'],
      ].map(([k, label, type, ac]) => (
        <label key={k} className="block">
          <span className="text-xs font-semibold text-grey-700">{label}</span>
          <input className="input mt-1" type={type} name={k} autoComplete={ac} required value={form[k]} onChange={set(k)} />
        </label>
      ))}

      <label className="block">
        <span className="text-xs font-semibold text-grey-700">Create login password *</span>
        <input
          className="input mt-1"
          type="password"
          name="new-password"
          autoComplete="new-password"
          required
          minLength={8}
          placeholder="Min 8 chars with letter & number"
          value={form.password}
          onChange={set('password')}
        />
      </label>

      {/* Email + OTP Verification */}
      <div className="sm:col-span-2 rounded-xl border border-mist-300 p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-grey-700 flex items-center gap-1.5">
            Email address <span className="text-red-500">*</span>
          </span>
          {otpState === 'verified' && (
            <span className="chip bg-brand-50 text-brand-700"><CheckCircle2 className="w-3.5 h-3.5" /> Verified</span>
          )}
        </div>
        <div className="flex gap-2">
          <input
            className="input"
            type="email"
            required
            placeholder="vendor@yourbrand.com"
            value={form.email}
            disabled={otpState === 'verified'}
            onChange={(e) => {
              setForm({ ...form, email: e.target.value });
              if (otpState !== 'idle') setOtpState('idle');
            }}
          />
          {otpState !== 'verified' && (
            <button
              type="button"
              disabled={!emailOk || otpState === 'sending' || timer > 0}
              onClick={handleSendOtp}
              className="btn-primary whitespace-nowrap !px-4"
            >
              {otpState === 'sending' ? <Loader2 className="w-4 h-4 animate-spin" /> : otpState === 'idle' ? 'Verify Email' : timer > 0 ? `Resend ${timer}s` : 'Resend'}
            </button>
          )}
        </div>
        {(otpState === 'sent' || otpState === 'verifying') && (
          <div className="mt-3">
            <p className="text-[11px] text-grey-500 mb-1.5">
              We sent a 6-digit verification code to <strong>{form.email}</strong>.
              {previewOtp && (
                <span className="ml-1.5 text-brand-700 font-semibold">
                  (SMTP not configured — Dev code: <span className="font-mono">{previewOtp}</span>)
                </span>
              )}
            </p>
            <div className="flex gap-2">
              <input
                className="input tracking-[0.5em] font-bold text-center"
                inputMode="numeric"
                maxLength={6}
                placeholder="••••••"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              />
              <button type="button" disabled={otp.length !== 6 || otpState === 'verifying'} onClick={handleVerifyOtp} className="btn-accent whitespace-nowrap">
                {otpState === 'verifying' ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Verify OTP'}
              </button>
            </div>
            {otpError && <p className="text-xs text-red-600 mt-1">{otpError}</p>}
          </div>
        )}
      </div>

      {/* Mobile number */}
      <label className="sm:col-span-2 block">
        <span className="text-xs font-semibold text-grey-700 flex items-center gap-1.5 mb-1">
          <Smartphone className="w-4 h-4" /> Mobile number <span className="text-red-500">*</span>
        </span>
        <div className="flex gap-2">
          <span className="input !w-16 text-center text-grey-500 bg-mist-50">+91</span>
          <input
            className="input"
            inputMode="numeric"
            maxLength={10}
            required
            placeholder="10-digit mobile number"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '') })}
          />
        </div>
      </label>

      {/* PAN Verification */}
      <div className="sm:col-span-2 rounded-xl border border-mist-300 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-semibold text-grey-700 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" /> PAN verification <span className="text-red-500">*</span>
          </span>
          {panVerifiedLive ? (
            <span className="chip bg-brand-50 text-brand-700"><BadgeCheck className="w-3.5 h-3.5" /> Verified via DigiLocker</span>
          ) : panChecked ? (
            <span className="chip bg-amber-50 text-amber-800">PAN Recorded (Admin Review)</span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            className="input flex-1 min-w-[180px] uppercase font-mono tracking-wider"
            maxLength={10}
            required
            disabled={panChecked}
            placeholder="PAN Number (e.g. ABCPK1234F)"
            value={panNumber}
            onChange={(e) => {
              setPanNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
              setPanChecked(false);
              setPanVerifiedLive(false);
              setPanError('');
              setPanNotice('');
            }}
          />
          {!panChecked && (
            <button
              type="button"
              disabled={!panValid || panVerifying}
              onClick={handleVerifyPan}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#1A3B8B] text-white text-xs font-semibold hover:bg-[#152f70] disabled:opacity-50 whitespace-nowrap"
            >
              {panVerifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              Verify PAN
            </button>
          )}
          <label className="btn-ghost justify-center text-xs cursor-pointer whitespace-nowrap">
            {panDoc ? 'PAN Card Attached ✓' : 'Upload PAN (optional)'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) setPanDoc(file.name);
              }}
            />
          </label>
        </div>
        {panNotice && <p className="text-[11px] text-amber-700">{panNotice}</p>}
        {panError && <p className="text-xs text-red-600">{panError}</p>}
      </div>

      <label className="block">
        <span className="text-xs font-semibold text-grey-700">
          GSTIN <span className="text-grey-400 font-normal">(optional)</span>
        </span>
        <input className="input mt-1 uppercase" maxLength={15} placeholder="Leave blank if not registered" value={form.gst} onChange={set('gst')} />
      </label>
      <label className="block">
        <span className="text-xs font-semibold text-grey-700">Main department</span>
        <select className="input mt-1" value={form.department} onChange={set('department')}>
          {departments.map((d) => (
            <option key={d.id}>{d.name}</option>
          ))}
        </select>
      </label>
      {/* Categories you want to sell in (required, 1–5) */}
      <div className="sm:col-span-2 rounded-xl border border-mist-300 p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-grey-700 flex items-center gap-1.5">
            <Tags className="w-4 h-4 text-brand-700" /> Categories you want to sell in <span className="text-red-500">*</span>
          </span>
          <span className="text-[11px] text-grey-500">Pick 1–5 sub-categories</span>
        </div>
        <CategoryMultiSelect value={allowedCategories} onChange={setAllowedCategories} min={1} max={5} />
      </div>

      <label className="block sm:col-span-2">
        <span className="text-xs font-semibold text-grey-700">Approx. number of products</span>
        <input className="input mt-1" type="number" min={1} required value={form.skus} onChange={set('skus')} />
      </label>

      {error && <p className="sm:col-span-2 text-sm text-red-600 bg-red-50 rounded-md px-3 py-2">{error}</p>}

      <button disabled={submitting} className="btn-accent sm:col-span-2 !py-3 mt-1 disabled:opacity-50">
        {submitting ? 'Submitting…' : 'Submit application'} <ArrowRight className="w-4 h-4" />
      </button>
    </form>
  );
}
