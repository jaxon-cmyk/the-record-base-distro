import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Crown, Loader2, Plus, Save, Trash2, Sparkles, Users, Building2 } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Switch } from '../../components/ui/switch';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../components/ui/select';

const emptyForm = {
  slot_key: '',
  name: '',
  title: '',
  support_role: '',
  message: '',
  description: '',
  image_url: '',
  pages: ['pricing', 'careers'],
  section: 'custom',
  order_index: 0,
  vacant: false,
  abbreviation: '',
  active: true,
};

const sectionOptions = [
  { value: 'leadership', label: 'Leadership' },
  { value: 'executive', label: 'Team' },
  { value: 'department_head', label: 'Department' },
  { value: 'custom', label: 'Custom' },
];

const pageOptions = [
  { value: 'pricing', label: 'Pricing' },
  { value: 'careers', label: 'Careers' },
];

const pageFilterOptions = [
  { value: 'all', label: 'All Cards' },
  { value: 'pricing', label: 'Pricing' },
  { value: 'careers', label: 'Careers' },
];

function TogglePill({ active, onClick, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
        active ? 'bg-[#0070f3] text-white' : 'bg-white/5 text-gray-300 hover:bg-white/10'
      }`}
    >
      {label}
    </button>
  );
}

export default function AdminSiteStaff() {
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [search, setSearch] = useState('');
  const [pageFilter, setPageFilter] = useState('all');
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [selectedImageFile, setSelectedImageFile] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const openCard = useCallback((card) => {
    setSelectedId(card.id || card.slot_key || '');
    setForm({
      slot_key: card.slot_key || '',
      name: card.name || '',
      title: card.title || '',
      support_role: card.support_role || '',
      message: card.message || '',
      description: card.description || '',
      image_url: card.image_url || '',
      pages: Array.isArray(card.pages) ? card.pages : ['pricing', 'careers'],
      section: card.section || 'custom',
      order_index: Number(card.order_index || 0),
      vacant: Boolean(card.vacant),
      abbreviation: card.abbreviation || '',
      active: card.active !== false,
    });
    setSelectedImageFile(null);
  }, []);

  const loadCards = useCallback(async ({ openFirst = false } = {}) => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getSiteStaff();
      setCards(Array.isArray(data) ? data : []);
      if (openFirst && data?.length) {
        openCard(data[0]);
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load site staff cards.');
    } finally {
      setLoading(false);
    }
  }, [openCard]);

  useEffect(() => {
    loadCards({ openFirst: true });
  }, [loadCards]);

  const resetForm = () => {
    setSelectedId('');
    setForm(emptyForm);
    setSelectedImageFile(null);
  };

  const togglePage = (page) => {
    setForm((current) => {
      const pages = new Set(current.pages || []);
      if (pages.has(page)) {
        pages.delete(page);
      } else {
        pages.add(page);
      }
      return { ...current, pages: Array.from(pages) };
    });
  };

  const uploadImageIfNeeded = async () => {
    if (!selectedImageFile) return form.image_url.trim();
    const { data } = await adminAPI.uploadSiteStaffImage(selectedImageFile);
    return data?.image_url || '';
  };

  const handleSave = async () => {
    setError('');
    setSuccess('');
    if (!form.name.trim() || !form.title.trim()) {
      setError('Name and title are required.');
      return;
    }
    if (!form.pages.length) {
      setError('Choose at least one page target.');
      return;
    }

    setSaving(true);
    try {
      const imageUrl = await uploadImageIfNeeded();
      const payload = {
        ...form,
        image_url: imageUrl || form.image_url.trim() || null,
        pages: form.pages,
        order_index: Number(form.order_index || 0),
        active: form.active,
        vacant: form.vacant,
        support_role: form.support_role.trim() || null,
        message: form.message.trim() || null,
        description: form.description.trim() || null,
        abbreviation: form.abbreviation.trim() || null,
        slot_key: form.slot_key.trim() || undefined,
      };

      if (selectedId) {
        await adminAPI.updateSiteStaff(selectedId, payload);
        setSuccess('Staff card updated.');
      } else {
        await adminAPI.createSiteStaff(payload);
        setSuccess('Staff card created.');
      }
      resetForm();
      await loadCards();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save staff card.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    if (!window.confirm('Remove this staff card from the public pages?')) return;
    setDeletingId(selectedId);
    setError('');
    setSuccess('');
    try {
      await adminAPI.deleteSiteStaff(selectedId);
      setSuccess('Staff card removed.');
      resetForm();
      await loadCards();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to remove staff card.');
    } finally {
      setDeletingId('');
    }
  };

  const filteredCards = useMemo(() => {
    return cards.filter((card) => {
      const query = search.trim().toLowerCase();
      const matchesSearch = !query || [
        card.name,
        card.title,
        card.support_role,
        card.section,
        card.slot_key,
      ].filter(Boolean).some((value) => String(value).toLowerCase().includes(query));
      const matchesPage = pageFilter === 'all' || (card.pages || []).includes(pageFilter);
      return matchesSearch && matchesPage;
    });
  }, [cards, search, pageFilter]);

  const activeCount = cards.filter((card) => card.active !== false).length;

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.28em] text-[#66a8ff] mb-2">Owner content studio</p>
            <h1 className="font-unbounded text-3xl font-bold text-white">Site Staff</h1>
            <p className="mt-2 max-w-2xl text-sm text-gray-400">
              Edit the staff shown on Pricing and Careers, upload portraits, and add new leadership or department seats.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-2xl border border-white/10 bg-surface px-4 py-3">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Cards</p>
              <p className="font-unbounded text-xl text-white">{cards.length}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-surface px-4 py-3">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Active</p>
              <p className="font-unbounded text-xl text-emerald-300">{activeCount}</p>
            </div>
          </div>
        </div>

        {(error || success) && (
          <div className={`mb-6 rounded-xl border p-4 text-sm ${error ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'}`}>
            {error || success}
          </div>
        )}

        <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
          <section className="rounded-3xl border border-white/10 bg-surface p-5 sm:p-6">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-unbounded text-lg text-white">Public staff cards</h2>
                <p className="text-sm text-gray-400">These cards feed both public pages.</p>
              </div>
              <Button type="button" onClick={resetForm} className="bg-white/10 text-white hover:bg-white/15">
                <Plus className="mr-2 h-4 w-4" />
                New Card
              </Button>
            </div>

            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex-1">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name, title, role, or slot..."
                  className="bg-surface-elevated border-white/10 text-white"
                />
              </div>
              <div className="flex gap-2">
                {pageFilterOptions.map((option) => (
                  <TogglePill
                    key={option.value}
                    active={pageFilter === option.value}
                    onClick={() => setPageFilter(option.value)}
                    label={option.label}
                  />
                ))}
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
              </div>
            ) : filteredCards.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-black/20 p-8 text-center text-gray-400">
                No matching staff cards found.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredCards.map((card) => {
                  const isSelected = selectedId === card.id;
                  const sections = {
                    leadership: { icon: Crown, label: 'Leadership' },
                    executive: { icon: Building2, label: 'Team' },
                    department_head: { icon: Users, label: 'Department' },
                    custom: { icon: Sparkles, label: 'Custom' },
                  };
                  const sectionMeta = sections[card.section] || sections.custom;
                  const SectionIcon = sectionMeta.icon;

                  return (
                    <motion.button
                      key={card.id}
                      type="button"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      onClick={() => openCard(card)}
                      className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                        isSelected ? 'border-[#0070f3]/50 bg-[#0070f3]/10' : 'border-white/10 bg-black/20 hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-3">
                          <div className="h-12 w-12 overflow-hidden rounded-xl border border-white/10 bg-white/5">
                            {card.image_url ? (
                              <img src={card.image_url} alt={card.name} className="h-full w-full object-cover" />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-gray-500">
                                <SectionIcon className="h-5 w-5" />
                              </div>
                            )}
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium text-white">{card.name}</p>
                              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] uppercase tracking-[0.18em] text-gray-200">
                                {card.title}
                              </span>
                              {!card.active && (
                                <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] uppercase tracking-[0.18em] text-red-200">
                                  Hidden
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-sm text-gray-400">{card.support_role || 'No support role'}</p>
                            <p className="mt-1 text-xs uppercase tracking-[0.18em] text-gray-500">
                              {sectionMeta.label} • {card.pages?.join(', ')} • L{card.order_index || 0}
                            </p>
                          </div>
                        </div>
                        <div className="text-xs text-gray-500">
                          <p>{card.slot_key}</p>
                          <p className="mt-1">{card.vacant ? 'Vacant' : 'Occupied'}</p>
                        </div>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-white/10 bg-surface p-5 sm:p-6">
            <div className="mb-5 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-unbounded text-lg text-white">{selectedId ? 'Edit card' : 'Create card'}</h2>
                <p className="text-sm text-gray-400">Set the visuals and copy shown on the public pages.</p>
              </div>
              <Button type="button" onClick={handleDelete} disabled={!selectedId || deletingId === selectedId} className="bg-red-500/15 text-red-200 hover:bg-red-500/25">
                {deletingId === selectedId ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                Remove
              </Button>
            </div>

            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="text-gray-400">Slot Key</Label>
                  <Input
                    value={form.slot_key}
                    onChange={(e) => setForm((current) => ({ ...current, slot_key: e.target.value }))}
                    placeholder="leadership-new-seat"
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>
                <div>
                  <Label className="text-gray-400">Section</Label>
                  <Select value={form.section} onValueChange={(value) => setForm((current) => ({ ...current, section: value }))}>
                    <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      {sectionOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value} className="text-white hover:bg-white/10">
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="text-gray-400">Name</Label>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))}
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>
                <div>
                  <Label className="text-gray-400">Title</Label>
                  <Input
                    value={form.title}
                    onChange={(e) => setForm((current) => ({ ...current, title: e.target.value }))}
                    placeholder="Chief Revenue Officer"
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="text-gray-400">Support Role</Label>
                  <Input
                    value={form.support_role}
                    onChange={(e) => setForm((current) => ({ ...current, support_role: e.target.value }))}
                    placeholder="Vice Chairman Of The Board"
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>
                <div>
                  <Label className="text-gray-400">Abbreviation</Label>
                  <Input
                    value={form.abbreviation}
                    onChange={(e) => setForm((current) => ({ ...current, abbreviation: e.target.value }))}
                    placeholder="CFO"
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="text-gray-400">Image URL</Label>
                  <Input
                    value={form.image_url}
                    onChange={(e) => setForm((current) => ({ ...current, image_url: e.target.value }))}
                    placeholder="/uploads/site-staff/..."
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>
                <div>
                  <Label className="text-gray-400">Upload Portrait</Label>
                  <Input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/webp"
                    onChange={(e) => setSelectedImageFile(e.target.files?.[0] || null)}
                    className="mt-1 bg-surface-elevated border-white/10 text-white file:mr-4 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-white"
                  />
                </div>
              </div>

              <div>
                <Label className="text-gray-400">Message</Label>
                <Textarea
                  value={form.message}
                  onChange={(e) => setForm((current) => ({ ...current, message: e.target.value }))}
                  className="mt-1 min-h-[90px] bg-surface-elevated border-white/10 text-white"
                />
              </div>

              <div>
                <Label className="text-gray-400">Description</Label>
                <Textarea
                  value={form.description}
                  onChange={(e) => setForm((current) => ({ ...current, description: e.target.value }))}
                  className="mt-1 min-h-[110px] bg-surface-elevated border-white/10 text-white"
                />
              </div>

              <div>
                <Label className="text-gray-400">Pages</Label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {pageOptions.map((option) => (
                    <TogglePill
                      key={option.value}
                      active={(form.pages || []).includes(option.value)}
                      onClick={() => togglePage(option.value)}
                      label={option.label}
                    />
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="text-gray-400">Order Index</Label>
                  <Input
                    type="number"
                    value={form.order_index}
                    onChange={(e) => setForm((current) => ({ ...current, order_index: Number(e.target.value) }))}
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
                    <div>
                      <p className="text-sm font-medium text-white">Vacant Seat</p>
                      <p className="text-xs text-gray-400">Show the placeholder style on public pages.</p>
                    </div>
                    <Switch checked={form.vacant} onCheckedChange={(checked) => setForm((current) => ({ ...current, vacant: checked }))} />
                  </div>
                  <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
                    <div>
                      <p className="text-sm font-medium text-white">Active</p>
                      <p className="text-xs text-gray-400">Hidden cards stay stored but do not show publicly.</p>
                    </div>
                    <Switch checked={form.active} onCheckedChange={(checked) => setForm((current) => ({ ...current, active: checked }))} />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <Button type="button" onClick={resetForm} variant="outline" className="border-white/10 text-white hover:bg-white/10">
                  Clear
                </Button>
                <Button type="button" onClick={handleSave} disabled={saving} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Save Card
                </Button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </Layout>
  );
}
