import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import {
  Briefcase,
  Clock3,
  FileText,
  Loader2,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Pencil,
} from 'lucide-react';
import { motion } from 'framer-motion';

const emptyListingForm = {
  title: '',
  department: '',
  location: '',
  employment_type: 'full-time',
  summary: '',
  description: '',
  responsibilitiesText: '',
  requirementsText: '',
  salary_range: '',
  featured: false,
  active: true,
};

const aiPromptPresets = [
  'Write this as a modern artist relations role focused on communication and release support.',
  'Make this sound more senior and strategic for a fast-moving music company.',
  'Turn this into a remote-friendly operations role with clear ownership and strong follow-through.',
];

const applicationStatuses = [
  { value: 'submitted', label: 'Submitted', color: 'text-[#0070f3]' },
  { value: 'reviewed', label: 'Reviewed', color: 'text-amber-300' },
  { value: 'interview', label: 'Interview', color: 'text-cyan-300' },
  { value: 'rejected', label: 'Rejected', color: 'text-red-300' },
  { value: 'hired', label: 'Hired', color: 'text-emerald-300' },
];

function normalizeApplicationStatus(status) {
  return status === 'new' ? 'submitted' : status;
}

function splitLines(text) {
  return (text || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export default function AdminCareers() {
  const [listings, setListings] = useState([]);
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [listingDialogOpen, setListingDialogOpen] = useState(false);
  const [appDialogOpen, setAppDialogOpen] = useState(false);
  const [editingListing, setEditingListing] = useState(null);
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [savingListing, setSavingListing] = useState(false);
  const [savingApplication, setSavingApplication] = useState(false);
  const [selectedApplicationIds, setSelectedApplicationIds] = useState([]);
  const [listingForm, setListingForm] = useState(emptyListingForm);
  const [listingPrompt, setListingPrompt] = useState('');
  const [listingGenerating, setListingGenerating] = useState(false);
  const [listingGenerationError, setListingGenerationError] = useState('');

  const loadData = async () => {
    try {
      const [{ data: listingData }, { data: applicationData }] = await Promise.all([
        adminAPI.getCareerListings(),
        adminAPI.getCareerApplications(),
      ]);
      setListings(listingData || []);
      setApplications(applicationData || []);
    } catch (err) {
      console.error('Failed to load careers data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredListings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return listings.filter((item) => {
      if (!q) return true;
      return [item.title, item.department, item.location, item.summary].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [listings, search]);

  const filteredApplications = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((item) => {
      if (!q) return true;
      return [item.full_name, item.email, item.listing_title, item.location].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [applications, search]);

  const applicationCounts = useMemo(() => {
    return applicationStatuses.reduce((acc, status) => {
      acc[status.value] = applications.filter((item) => normalizeApplicationStatus(item.status) === status.value).length;
      return acc;
    }, {});
  }, [applications]);

  const startCreateListing = () => {
    setEditingListing(null);
    setListingForm(emptyListingForm);
    setListingPrompt('');
    setListingDialogOpen(true);
  };

  const startEditListing = (listing) => {
    setEditingListing(listing);
    setListingForm({
      title: listing.title || '',
      department: listing.department || '',
      location: listing.location || '',
      employment_type: listing.employment_type || 'full-time',
      summary: listing.summary || '',
      description: listing.description || '',
      responsibilitiesText: (listing.responsibilities || []).join('\n'),
      requirementsText: (listing.requirements || []).join('\n'),
      salary_range: listing.salary_range || '',
      featured: !!listing.featured,
      active: !!listing.active,
    });
    setListingPrompt('');
    setListingDialogOpen(true);
  };

  const saveListing = async () => {
    if (!listingForm.title.trim() || !listingForm.department.trim() || !listingForm.location.trim() || !listingForm.summary.trim() || !listingForm.description.trim()) {
      return;
    }

    setSavingListing(true);
    try {
      const payload = {
        title: listingForm.title,
        department: listingForm.department,
        location: listingForm.location,
        employment_type: listingForm.employment_type,
        summary: listingForm.summary,
        description: listingForm.description,
        responsibilities: splitLines(listingForm.responsibilitiesText),
        requirements: splitLines(listingForm.requirementsText),
        salary_range: listingForm.salary_range || null,
        featured: listingForm.featured,
        active: listingForm.active,
      };

      if (editingListing?.id) {
        await adminAPI.updateCareerListing(editingListing.id, payload);
      } else {
        await adminAPI.createCareerListing(payload);
      }

      setListingDialogOpen(false);
      await loadData();
    } catch (err) {
      console.error('Failed to save listing:', err);
    } finally {
      setSavingListing(false);
    }
  };

  const generateListingDraft = async (mode = 'form') => {
    setListingGenerating(true);
    setListingGenerationError('');
    try {
      const promptOnly = mode === 'prompt' && listingPrompt.trim();
      const { data } = await adminAPI.generateCareerListing({
        title: promptOnly ? '' : listingForm.title,
        department: promptOnly ? '' : listingForm.department,
        location: promptOnly ? '' : listingForm.location,
        employment_type: promptOnly ? '' : listingForm.employment_type,
        summary: promptOnly ? '' : listingForm.summary,
        description: promptOnly ? '' : listingForm.description,
        responsibilities_text: promptOnly ? '' : listingForm.responsibilitiesText,
        requirements_text: promptOnly ? '' : listingForm.requirementsText,
        salary_range: promptOnly ? null : (listingForm.salary_range || null),
        prompt: listingPrompt,
      });

      const draft = data?.career_listing_draft || data?.draft || data;
      if (draft) {
        setListingForm((current) => ({
          ...current,
          title: draft.title ?? current.title,
          department: draft.department ?? current.department,
          location: draft.location ?? current.location,
          employment_type: draft.employment_type ?? current.employment_type,
          summary: draft.summary ?? current.summary,
          description: draft.description ?? current.description,
          responsibilitiesText: Array.isArray(draft.responsibilities)
            ? draft.responsibilities.join('\n')
            : current.responsibilitiesText,
          requirementsText: Array.isArray(draft.requirements)
            ? draft.requirements.join('\n')
            : current.requirementsText,
          salary_range: draft.salary_range ?? current.salary_range,
        }));
      }
    } catch (err) {
      console.error('Failed to generate career listing draft:', err);
      setListingGenerationError(err.response?.data?.detail || 'Could not generate a listing draft right now.');
    } finally {
      setListingGenerating(false);
    }
  };

  const insertPromptPreset = (value) => {
    setListingPrompt(value);
  };

  const deleteListing = async (listing) => {
    if (!window.confirm(`Delete the listing "${listing.title}"?`)) return;
    try {
      await adminAPI.deleteCareerListing(listing.id);
      await loadData();
    } catch (err) {
      console.error('Failed to delete listing:', err);
    }
  };

  const toggleListingActive = async (listing) => {
    try {
      await adminAPI.updateCareerListing(listing.id, { active: !listing.active });
      await loadData();
    } catch (err) {
      console.error('Failed to update listing status:', err);
    }
  };

  const openApplication = (application) => {
    setSelectedApplication(application);
    setAppDialogOpen(true);
  };

  const toggleSelectedApplication = (applicationId) => {
    setSelectedApplicationIds((current) => (
      current.includes(applicationId)
        ? current.filter((id) => id !== applicationId)
        : [...current, applicationId]
    ));
  };

  const deleteSingleApplication = async (applicationId) => {
    try {
      await adminAPI.deleteCareerApplication(applicationId);
      if (selectedApplication?.id === applicationId) {
        setAppDialogOpen(false);
        setSelectedApplication(null);
      }
      setSelectedApplicationIds((current) => current.filter((id) => id !== applicationId));
      await loadData();
    } catch (err) {
      console.error('Failed to delete application:', err);
    }
  };

  const deleteSelectedApplications = async () => {
    if (!selectedApplicationIds.length) return;
    if (!window.confirm(`Delete ${selectedApplicationIds.length} selected application(s)? This will also remove the uploaded resumes.`)) return;
    try {
      await adminAPI.bulkDeleteCareerApplications(selectedApplicationIds);
      setSelectedApplicationIds([]);
      if (selectedApplication && selectedApplicationIds.includes(selectedApplication.id)) {
        setAppDialogOpen(false);
        setSelectedApplication(null);
      }
      await loadData();
    } catch (err) {
      console.error('Failed to bulk delete applications:', err);
    }
  };

  const saveApplication = async (nextStatus) => {
    if (!selectedApplication) return;
    setSavingApplication(true);
    try {
      await adminAPI.updateCareerApplication(selectedApplication.id, { status: nextStatus });
      await loadData();
      setSelectedApplication((current) => current ? { ...current, status: nextStatus } : current);
    } catch (err) {
      console.error('Failed to update application:', err);
    } finally {
      setSavingApplication(false);
    }
  };

  const getStatusMeta = (status) => {
    const normalized = normalizeApplicationStatus(status);
    return applicationStatuses.find((item) => item.value === normalized) || applicationStatuses[0];
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
              <Briefcase className="w-5 h-5 text-[#0070f3]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white">Careers</h1>
              <p className="text-gray-400 text-sm">Create job listings and review applications.</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search jobs or applications"
                className="pl-10 bg-surface border-white/10 text-white"
              />
            </div>
            <Button onClick={startCreateListing} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
              <Plus className="w-4 h-4 mr-2" />
              New Listing
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 xl:grid-cols-5 gap-4 mb-8">
          <div className="rounded-2xl border border-white/10 bg-surface p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Listings</p>
            <p className="font-unbounded text-2xl text-white mt-2">{listings.length}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Applications</p>
            <p className="font-unbounded text-2xl text-white mt-2">{applications.length}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Submitted</p>
            <p className="font-unbounded text-2xl text-white mt-2">{applicationCounts.submitted || 0}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Interview</p>
            <p className="font-unbounded text-2xl text-white mt-2">{applicationCounts.interview || 0}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-surface p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Hired</p>
            <p className="font-unbounded text-2xl text-white mt-2">{applicationCounts.hired || 0}</p>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : (
          <div className="grid xl:grid-cols-[0.95fr_1.05fr] gap-6">
            <section className="rounded-3xl border border-white/10 bg-surface p-6">
              <div className="flex items-center justify-between gap-3 mb-5">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">Job Listings</p>
                  <h2 className="font-unbounded text-xl font-bold text-white">Open roles</h2>
                </div>
                <span className="text-sm text-gray-500">{filteredListings.length} shown</span>
              </div>

              <div className="space-y-4">
                {filteredListings.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-black/20 p-6 text-center text-gray-400">
                    <Sparkles className="w-10 h-10 mx-auto mb-3 text-[#66a8ff]" />
                    No listings match your search.
                  </div>
                ) : filteredListings.map((listing) => (
                  <motion.div
                    key={listing.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-2xl border border-white/10 bg-black/20 p-5"
                  >
                    <div className="flex flex-col gap-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 mb-2">
                            <span className="inline-flex items-center rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
                              {listing.department}
                            </span>
                            {listing.featured && (
                              <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200">
                                Featured
                              </span>
                            )}
                            <span className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${listing.active ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border border-white/10 bg-black/30 text-gray-300'}`}>
                              {listing.active ? 'Active' : 'Hidden'}
                            </span>
                          </div>
                          <h3 className="font-unbounded text-lg font-bold text-white">{listing.title}</h3>
                          <p className="text-sm text-gray-400 mt-2 leading-6">{listing.summary}</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 text-xs text-gray-400">
                        <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {listing.location}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1">
                          <Clock3 className="w-3.5 h-3.5" />
                          {listing.employment_type?.replace('-', ' ')}
                        </span>
                        {listing.salary_range && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1">
                            {listing.salary_range}
                          </span>
                        )}
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4">
                        <div>
                          <p className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-2">Responsibilities</p>
                          <div className="space-y-2">
                            {(listing.responsibilities || []).slice(0, 4).map((item) => (
                              <div key={item} className="flex gap-2 text-sm text-gray-300">
                                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#0070f3]" />
                                <span>{item}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div>
                          <p className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-2">Requirements</p>
                          <div className="space-y-2">
                            {(listing.requirements || []).slice(0, 4).map((item) => (
                              <div key={item} className="flex gap-2 text-sm text-gray-300">
                                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                <span>{item}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-3">
                        <Button onClick={() => startEditListing(listing)} variant="outline" className="border-white/10 text-white hover:bg-white/10">
                          <Pencil className="w-4 h-4 mr-2" />
                          Edit
                        </Button>
                        <Button onClick={() => toggleListingActive(listing)} variant="outline" className="border-white/10 text-white hover:bg-white/10">
                          {listing.active ? 'Hide' : 'Show'}
                        </Button>
                        <Button onClick={() => deleteListing(listing)} variant="outline" className="border-red-500/40 text-red-300 hover:bg-red-500/10">
                          <Trash2 className="w-4 h-4 mr-2" />
                          Delete
                        </Button>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            </section>

            <section className="rounded-3xl border border-white/10 bg-surface p-6">
              <div className="flex items-center justify-between gap-3 mb-5">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">Applications</p>
                  <h2 className="font-unbounded text-xl font-bold text-white">Incoming applicants</h2>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm text-gray-500">{filteredApplications.length} shown</span>
                  {selectedApplicationIds.length > 0 && (
                    <Button
                      onClick={deleteSelectedApplications}
                      variant="outline"
                      className="border-red-500/40 text-red-300 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      Delete Selected ({selectedApplicationIds.length})
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-4">
                {filteredApplications.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-black/20 p-6 text-center text-gray-400">
                    <FileText className="w-10 h-10 mx-auto mb-3 text-[#66a8ff]" />
                    No applications yet.
                  </div>
                ) : filteredApplications.map((application, index) => {
                  const statusMeta = getStatusMeta(application.status);
                  return (
                    <motion.button
                      key={application.id}
                      type="button"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.04 }}
                      onClick={() => openApplication(application)}
                      className="w-full text-left rounded-2xl border border-white/10 bg-black/20 p-5 hover:border-[#0070f3]/40 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <label
                          className="mt-1 inline-flex items-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={selectedApplicationIds.includes(application.id)}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => toggleSelectedApplication(application.id)}
                            className="h-4 w-4 rounded border-white/20 bg-black/30 text-[#0070f3] focus:ring-[#0070f3]"
                          />
                        </label>
                        <div>
                          <div className="flex items-center gap-2 mb-2">
                            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
                              {application.listing_title}
                            </span>
                            <span className={`text-xs font-semibold uppercase tracking-[0.18em] ${statusMeta.color}`}>
                              {statusMeta.label}
                            </span>
                          </div>
                          <h3 className="font-semibold text-white">{application.full_name}</h3>
                          <p className="text-sm text-gray-400">{application.email}</p>
                          <p className="text-xs text-gray-500 mt-2">
                            {application.location || 'No location provided'} • {new Date(application.created_at).toLocaleString()}
                          </p>
                        </div>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </div>

      <Dialog open={listingDialogOpen} onOpenChange={setListingDialogOpen}>
        <DialogContent className="bg-surface border-white/10 max-w-3xl">
          <DialogHeader className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <DialogTitle className="text-white font-unbounded">
                  {editingListing ? 'Edit Listing' : 'New Listing'}
                </DialogTitle>
                <DialogDescription className="text-gray-400">
                  Draft or refine the role details, then use the prompt assistant to shape the listing before saving.
                </DialogDescription>
              </div>
              <Button
                type="button"
                onClick={generateListingDraft}
                disabled={listingGenerating}
                variant="outline"
                className="shrink-0 border-white/10 text-white hover:bg-white/10"
              >
                {listingGenerating ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2" />}
                Generate Listing
              </Button>
            </div>
          </DialogHeader>

          {listingGenerationError && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
              {listingGenerationError}
            </div>
          )}

          <div className="space-y-4 mt-4">
            <div className="rounded-2xl border border-white/10 bg-black/20 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-[#66a8ff] mb-1">AI Prompt Assistant</p>
                  <p className="text-sm text-gray-400">Describe the role you want, or ask the AI to turn a rough idea into a full listing.</p>
                </div>
                <Button
                  type="button"
                  onClick={() => generateListingDraft('prompt')}
                  disabled={listingGenerating}
                  variant="outline"
                  className="border-white/10 text-white hover:bg-white/10"
                >
                  {listingGenerating ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2" />}
                  Generate From Prompt
                </Button>
              </div>
                <Textarea
                value={listingPrompt}
                onChange={(e) => setListingPrompt(e.target.value)}
                className="bg-surface-elevated border-white/10 text-white h-24 resize-none"
                placeholder="Example: Create a senior artist relations role for a fast-moving label. Keep it remote-friendly, emphasize communication and release support, and make the tone polished but not corporate."
              />
              <div className="flex flex-wrap gap-2">
                {aiPromptPresets.map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    variant="outline"
                    className="border-white/10 text-gray-300 hover:bg-white/10"
                    onClick={() => insertPromptPreset(preset)}
                  >
                    {preset}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-gray-500">
                Tip: you can leave the form blank and describe the role in the prompt. The AI will build the listing from that brief.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-gray-300 text-xs">Title *</Label>
                <Input
                  value={listingForm.title}
                  onChange={(e) => setListingForm((current) => ({ ...current, title: e.target.value }))}
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                  placeholder="Artist Relations Manager"
                />
              </div>
              <div>
                <Label className="text-gray-300 text-xs">Department *</Label>
                <Input
                  value={listingForm.department}
                  onChange={(e) => setListingForm((current) => ({ ...current, department: e.target.value }))}
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                  placeholder="Operations"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-gray-300 text-xs">Location *</Label>
                <Input
                  value={listingForm.location}
                  onChange={(e) => setListingForm((current) => ({ ...current, location: e.target.value }))}
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                  placeholder="Remote / Dallas, TX"
                />
              </div>
              <div>
                <Label className="text-gray-300 text-xs">Employment Type</Label>
                <Select
                  value={listingForm.employment_type}
                  onValueChange={(value) => setListingForm((current) => ({ ...current, employment_type: value }))}
                >
                  <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-surface border-white/10">
                    <SelectItem value="full-time" className="text-white">Full-time</SelectItem>
                    <SelectItem value="part-time" className="text-white">Part-time</SelectItem>
                    <SelectItem value="contract" className="text-white">Contract</SelectItem>
                    <SelectItem value="internship" className="text-white">Internship</SelectItem>
                    <SelectItem value="freelance" className="text-white">Freelance</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label className="text-gray-300 text-xs">Salary Range</Label>
              <Input
                value={listingForm.salary_range}
                onChange={(e) => setListingForm((current) => ({ ...current, salary_range: e.target.value }))}
                className="mt-1 bg-surface-elevated border-white/10 text-white"
                placeholder="$60k - $80k"
              />
            </div>

            <div>
              <Label className="text-gray-300 text-xs">Summary *</Label>
              <Textarea
                value={listingForm.summary}
                onChange={(e) => setListingForm((current) => ({ ...current, summary: e.target.value }))}
                className="mt-1 bg-surface-elevated border-white/10 text-white h-20 resize-none"
                placeholder="Short summary shown on the careers page"
              />
            </div>

            <div>
              <Label className="text-gray-300 text-xs">Description *</Label>
              <Textarea
                value={listingForm.description}
                onChange={(e) => setListingForm((current) => ({ ...current, description: e.target.value }))}
                className="mt-1 bg-surface-elevated border-white/10 text-white h-28 resize-none"
                placeholder="Longer description of the role"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-gray-300 text-xs">Responsibilities</Label>
                <Textarea
                  value={listingForm.responsibilitiesText}
                  onChange={(e) => setListingForm((current) => ({ ...current, responsibilitiesText: e.target.value }))}
                  className="mt-1 bg-surface-elevated border-white/10 text-white h-24 resize-none"
                  placeholder="One responsibility per line"
                />
              </div>
              <div>
                <Label className="text-gray-300 text-xs">Requirements</Label>
                <Textarea
                  value={listingForm.requirementsText}
                  onChange={(e) => setListingForm((current) => ({ ...current, requirementsText: e.target.value }))}
                  className="mt-1 bg-surface-elevated border-white/10 text-white h-24 resize-none"
                  placeholder="One requirement per line"
                />
              </div>
            </div>

            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-sm text-gray-300">
                <input
                  type="checkbox"
                  checked={listingForm.featured}
                  onChange={(e) => setListingForm((current) => ({ ...current, featured: e.target.checked }))}
                />
                Featured listing
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-300">
                <input
                  type="checkbox"
                  checked={listingForm.active}
                  onChange={(e) => setListingForm((current) => ({ ...current, active: e.target.checked }))}
                />
                Active
              </label>
            </div>

            <Button
              onClick={saveListing}
              disabled={savingListing || !listingForm.title.trim() || !listingForm.department.trim() || !listingForm.location.trim() || !listingForm.summary.trim() || !listingForm.description.trim()}
              className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
            >
              {savingListing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                'Save Listing'
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={appDialogOpen} onOpenChange={setAppDialogOpen}>
        <DialogContent className="bg-surface border-white/10 max-w-2xl">
          <DialogHeader className="space-y-1.5">
            <DialogTitle className="text-white font-unbounded">
              {selectedApplication?.full_name || 'Application'}
            </DialogTitle>
            <DialogDescription className="text-gray-400">
              Review the applicant details and update the status when needed.
            </DialogDescription>
          </DialogHeader>

          {selectedApplication && (
            <div className="space-y-4 mt-4">
              <div className="rounded-2xl border border-white/10 bg-black/20 p-5">
                <div className="flex flex-wrap gap-2 mb-3">
                  <span className="inline-flex items-center rounded-full border border-[#0070f3]/30 bg-[#0070f3]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9cc7ff]">
                    {selectedApplication.listing_title}
                  </span>
                  <span className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] ${getStatusMeta(selectedApplication.status).color}`}>
                    {getStatusMeta(selectedApplication.status).label}
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-gray-500 text-xs uppercase tracking-[0.18em]">Email</p>
                    <p className="text-white mt-1">{selectedApplication.email}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 text-xs uppercase tracking-[0.18em]">Location</p>
                    <p className="text-white mt-1">{selectedApplication.location || 'Not provided'}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 text-xs uppercase tracking-[0.18em]">Portfolio</p>
                    <p className="text-white mt-1 break-all">{selectedApplication.portfolio_url || 'Not provided'}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 text-xs uppercase tracking-[0.18em]">Resume</p>
                    {selectedApplication.resume_url ? (
                      <a
                        href={selectedApplication.resume_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#9cc7ff] mt-1 inline-block break-all underline underline-offset-4"
                      >
                        {selectedApplication.resume_original_filename || selectedApplication.resume_url}
                      </a>
                    ) : (
                      <p className="text-white mt-1">Not provided</p>
                    )}
                  </div>
                </div>

                <div className="mt-4">
                  <p className="text-gray-500 text-xs uppercase tracking-[0.18em] mb-2">Experience</p>
                  <p className="text-gray-200 text-sm leading-6 whitespace-pre-wrap">{selectedApplication.experience || 'No experience note provided.'}</p>
                </div>

                <div className="mt-4">
                  <p className="text-gray-500 text-xs uppercase tracking-[0.18em] mb-2">Cover Letter</p>
                  <p className="text-gray-200 text-sm leading-6 whitespace-pre-wrap">{selectedApplication.cover_letter}</p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <Label className="text-gray-300 text-xs">Update Status</Label>
                  <Select
                    value={selectedApplication.status}
                    onValueChange={(value) => setSelectedApplication((current) => current ? { ...current, status: value } : current)}
                  >
                    <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      {applicationStatuses.map((status) => (
                        <SelectItem key={status.value} value={status.value} className="text-white">
                          {status.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-end">
                  <Button
                    onClick={() => saveApplication(selectedApplication.status)}
                    disabled={savingApplication}
                    className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                  >
                    {savingApplication ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      'Save Status'
                    )}
                  </Button>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  onClick={() => deleteSingleApplication(selectedApplication.id)}
                  variant="outline"
                  className="border-red-500/40 text-red-300 hover:bg-red-500/10"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  Delete Application
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Layout>
  );
}
