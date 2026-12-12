import { api } from './api';

const REF_KEY = 'mafth_ref';
const VID_KEY = 'mafth_vid';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
let trackedThisLoad = false;

export function getOrCreateVisitorId() {
  if (typeof window === 'undefined') return 'srv';
  let vid = localStorage.getItem(VID_KEY);
  if (!vid) {
    vid =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(VID_KEY, vid);
  }
  return vid;
}

function setCookie(name, value, days) {
  if (typeof document === 'undefined') return;
  const expires = new Date(Date.now() + days * 864e5).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
}

function getCookie(name) {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function getSavedReferralCode() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(REF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.code && parsed.expiresAt > Date.now()) {
        return parsed.code;
      }
      localStorage.removeItem(REF_KEY);
    }
  } catch {
    localStorage.removeItem(REF_KEY);
  }
  return getCookie(REF_KEY);
}

export function clearSavedReferralCode() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(REF_KEY);
  setCookie(REF_KEY, '', -1);
}

export function captureReferralFromUrl() {
  if (typeof window === 'undefined' || trackedThisLoad) return;
  trackedThisLoad = true;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('ref')?.trim().toUpperCase();
    if (!raw || !/^[A-Z0-9-]{3,20}$/.test(raw)) return;

    localStorage.setItem(REF_KEY, JSON.stringify({ code: raw, expiresAt: Date.now() + THIRTY_DAYS_MS }));
    setCookie(REF_KEY, raw, 30);

    const visitorId = getOrCreateVisitorId();
    const landingPath = `${window.location.pathname}${window.location.search}`.slice(0, 300);
    api.post('/ref/visit', { code: raw, visitorId, landingPath }).catch(() => {});
  } catch {
    // silently ignore tracking failures
  }
}
