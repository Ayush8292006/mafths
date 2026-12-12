import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Save, ExternalLink } from 'lucide-react';
import { api } from '../../lib/api';
import { PageHeader, Panel, useMyShop } from '../../components/dashboard/ui';

export default function StoreProfilePage() {
  const { vendorId, vendorName, vendor, profile, refetch } = useMyShop();
  const [draft, setDraft] = useState({
    tagline: '',
    description: '',
    originCity: '',
    originStory: '',
    logo: '',
    banner: '',
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (vendor) {
      setDraft({
        tagline: profile.tagline || '',
        description: profile.description || '',
        originCity: profile.location || '',
        originStory: profile.originStory || '',
        logo: profile.logo || '',
        banner: profile.banner || '',
      });
    }
  }, [vendor?.id]);

  const set = (k, v) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setSaved(false);
    setError('');
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const payload = {
        tagline: draft.tagline,
        description: draft.description,
        originStory: draft.originStory,
        location: draft.originCity,
      };
      if (draft.logo) payload.logo = draft.logo;
      if (draft.banner) payload.banner = draft.banner;
      await api.patch('/vendor/me', payload);
      await refetch();
      setSaved(true);
    } catch (err) {
      setError(err?.message || 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Store Profile"
        subtitle="How your shop looks to customers on MAFTH."
        actions={
          <>
            <Link to={`/vendor/${vendor?.slug || vendorId}`} className="btn-ghost"><ExternalLink className="w-4 h-4" /> Preview shop</Link>
            <button onClick={handleSave} disabled={saving} className="btn-primary">
              <Save className="w-4 h-4" /> {saving ? 'Saving…' : saved ? 'Saved' : 'Save'}
            </button>
          </>
        }
      />

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-xl overflow-hidden border border-mist-300 mb-4 bg-white">
        <div className="relative h-36 bg-brand-800">
          {draft.banner && <img src={draft.banner} alt="" className="w-full h-full object-cover opacity-80" />}
        </div>
        <div className={`px-5 pb-5 flex items-end gap-4 ${draft.logo ? '-mt-8' : 'pt-4'}`}>
          {draft.logo && <img src={draft.logo} alt="" className="w-20 h-20 rounded-xl border-4 border-white object-cover shadow-card" />}
          <div className="pb-1">
            <div className="font-display text-xl font-bold">{vendorName}</div>
            <div className="text-xs text-grey-500">{draft.tagline}</div>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="About the shop">
          <div className="space-y-4">
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Tagline</span>
              <input className="input mt-1" value={draft.tagline} onChange={(e) => set('tagline', e.target.value)} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Description</span>
              <textarea className="input mt-1 min-h-[110px]" value={draft.description} onChange={(e) => set('description', e.target.value)} />
            </label>
          </div>
        </Panel>
        <Panel title="Shop media (Upload or URL)">
          <div className="space-y-4">
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Logo</span>
              <div className="flex gap-2 mt-1">
                <label className="btn-ghost !py-1.5 !px-3 text-xs cursor-pointer whitespace-nowrap">
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => set('logo', String(reader.result || ''));
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                <input className="input flex-1" placeholder="https://..." value={draft.logo} onChange={(e) => set('logo', e.target.value)} />
              </div>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Banner</span>
              <div className="flex gap-2 mt-1">
                <label className="btn-ghost !py-1.5 !px-3 text-xs cursor-pointer whitespace-nowrap">
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => set('banner', String(reader.result || ''));
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                <input className="input flex-1" placeholder="https://..." value={draft.banner} onChange={(e) => set('banner', e.target.value)} />
              </div>
            </label>
          </div>
        </Panel>
        <Panel title="Our origin / story (optional)" subtitle="Shown on your public shop page under Brand Origin." className="lg:col-span-2">
          <div className="grid sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Origin city</span>
              <input className="input mt-1" placeholder="e.g. Jaipur, Rajasthan" value={draft.originCity || ''} onChange={(e) => set('originCity', e.target.value)} />
            </label>
            <label className="block sm:col-span-3">
              <span className="text-xs font-semibold text-grey-700">Brand origin story</span>
              <textarea
                className="input mt-1 min-h-[100px]"
                placeholder="Share how your brand began, the artisans behind it, and what makes your craft unique…"
                value={draft.originStory || ''}
                onChange={(e) => set('originStory', e.target.value)}
              />
            </label>
          </div>
        </Panel>
      </div>
    </>
  );
}
