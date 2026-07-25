import { useEffect, useState } from 'react';
import { Layout } from '../components/Layout';
import { useAuth } from '../contexts/AuthContext';
import { authAPI, billingAPI, planInquiryAPI, privacyAPI, releasesAPI } from '../lib/api';
import { formatPlanName, getEffectivePlan, hasBrandingAccess } from '../lib/entitlements';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Loader2, Shield, User2, Building2, CheckCircle2, KeyRound, Sparkles, Percent, Copy, RefreshCw, Trash2, ExternalLink, Mail } from 'lucide-react';
import ManualReviewNotice from '../components/ManualReviewNotice';
import { isManualReviewActive } from '../lib/manualReview';

export default function Account() {
  const { user, refreshUser } = useAuth();
  const canManageLabelBranding = hasBrandingAccess(user);
  const manualReviewLocked = isManualReviewActive(user);
  const [form, setForm] = useState({
    legal_name: '',
    artist_name: '',
    label_name: '',
  });
  const [saving, setSaving] = useState(false);
  const [passwordSending, setPasswordSending] = useState(false);
  const [cancelingPlan, setCancelingPlan] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [billingMessage, setBillingMessage] = useState('');
  const [billingError, setBillingError] = useState('');
  const [inquiries, setInquiries] = useState([]);
  const [collaboratorSplits, setCollaboratorSplits] = useState([]);
  const [splitLoading, setSplitLoading] = useState(true);
  const [splitActionKey, setSplitActionKey] = useState('');
  const [supportToken, setSupportToken] = useState('');
  const [supportTokenExpiresAt, setSupportTokenExpiresAt] = useState('');
  const [supportTokenLoading, setSupportTokenLoading] = useState(false);
  const [supportTokenMessage, setSupportTokenMessage] = useState('');
  const [supportTokenError, setSupportTokenError] = useState('');
  const [supportTokenCopied, setSupportTokenCopied] = useState(false);
  const [emailPreferences, setEmailPreferences] = useState({
    product_updates: true,
    marketing_emails: false,
    research_invites: false,
    release_updates: true,
    payout_updates: true,
    team_updates: true,
    collaborator_updates: true,
    onboarding_emails: true,
  });
  const [emailPreferencesLoading, setEmailPreferencesLoading] = useState(true);
  const [emailPreferencesSaving, setEmailPreferencesSaving] = useState(false);
  const [emailPreferencesMessage, setEmailPreferencesMessage] = useState('');
  const [emailPreferencesError, setEmailPreferencesError] = useState('');

  useEffect(() => {
    setForm({
      legal_name: user?.legal_name || '',
      artist_name: user?.artist_name || '',
      label_name: user?.label_name || '',
    });
  }, [user?.legal_name, user?.artist_name, user?.label_name]);

  useEffect(() => {
    const loadInquiries = async () => {
      try {
        const { data } = await planInquiryAPI.getAll();
        setInquiries(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to load plan inquiries:', err);
      }
    };

    loadInquiries();
  }, []);

  useEffect(() => {
    const loadEmailPreferences = async () => {
      setEmailPreferencesLoading(true);
      try {
        const { data } = await privacyAPI.getCenter();
        const preferences = data?.preferences || {};
        setEmailPreferences({
          product_updates: preferences.product_updates !== false,
          marketing_emails: Boolean(preferences.marketing_emails),
          research_invites: Boolean(preferences.research_invites),
          release_updates: preferences.release_updates !== false,
          payout_updates: preferences.payout_updates !== false,
          team_updates: preferences.team_updates !== false,
          collaborator_updates: preferences.collaborator_updates !== false,
          onboarding_emails: preferences.onboarding_emails !== false,
        });
        setEmailPreferencesError('');
      } catch (err) {
        setEmailPreferencesError(err.response?.data?.detail || 'Email preferences could not be loaded.');
      } finally {
        setEmailPreferencesLoading(false);
      }
    };

    loadEmailPreferences();
  }, []);

  useEffect(() => {
    const loadCollaboratorSplits = async () => {
      setSplitLoading(true);
      try {
        const { data } = await releasesAPI.getMyCollaboratorSplits();
        setCollaboratorSplits(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to load collaborator split invites:', err);
      } finally {
        setSplitLoading(false);
      }
    };

    loadCollaboratorSplits();
  }, []);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const activePlan = (user?.active_paid_plan || user?.plan || '').toLowerCase();
  const subscriptionStatus = (user?.subscription_status || '').toLowerCase();
  const cancellablePlans = ['musician', 'musician_pro', 'label', 'api_portal', 'manager', 'growth'];
  const canCancelPlan = Boolean(user?.has_paid_subscription && cancellablePlans.includes(activePlan) && !['canceling', 'canceled'].includes(subscriptionStatus));
  const activePlanLabel = formatPlanName(activePlan || 'artist');
  const isCanceling = subscriptionStatus === 'canceling' || Boolean(user?.subscription_cancel_at_period_end);
  const showPlanCancellation = canCancelPlan || isCanceling;

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    if (manualReviewLocked) {
      setSaving(false);
      setError('Your account is under manual review. Profile details are locked until the review is cleared.');
      return;
    }
    try {
      const payload = {
        legal_name: form.legal_name,
        artist_name: form.artist_name,
        ...(canManageLabelBranding ? { label_name: form.label_name } : {}),
      };
      await authAPI.updateProfile(payload);
      await refreshUser();
      setMessage('Account settings updated.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not update your account right now.');
    } finally {
      setSaving(false);
    }
  };

  const sendPasswordReset = async () => {
    if (!user?.email) return;
    setPasswordSending(true);
    setMessage('');
    setError('');
    try {
      await authAPI.forgotPassword(user.email);
      setMessage('Password reset email sent.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not send password reset email.');
    } finally {
      setPasswordSending(false);
    }
  };

  const generateSupportToken = async () => {
    setSupportTokenLoading(true);
    setSupportTokenMessage('');
    setSupportTokenError('');
    setSupportTokenCopied(false);
    try {
      const { data } = await authAPI.createSupportToken();
      setSupportToken(data?.support_token || '');
      setSupportTokenExpiresAt(data?.expires_at || '');
      window.sessionStorage.setItem('trb_support_token_active', '1');
      setSupportTokenMessage('A new support token is active. Any older support token was revoked.');
    } catch (err) {
      setSupportTokenError(err.response?.data?.detail || 'Could not generate a support token right now.');
    } finally {
      setSupportTokenLoading(false);
    }
  };

  const copySupportToken = async () => {
    if (!supportToken) return;
    try {
      await navigator.clipboard.writeText(supportToken);
      setSupportTokenCopied(true);
      window.setTimeout(() => setSupportTokenCopied(false), 2000);
    } catch {
      setSupportTokenError('Could not copy the token. Select it and copy it manually.');
    }
  };

  const revokeSupportToken = async () => {
    setSupportTokenLoading(true);
    setSupportTokenError('');
    try {
      await authAPI.revokeSupportToken();
      setSupportToken('');
      setSupportTokenExpiresAt('');
      window.sessionStorage.removeItem('trb_support_token_active');
      setSupportTokenMessage('The support token was revoked.');
    } catch (err) {
      setSupportTokenError(err.response?.data?.detail || 'Could not revoke the support token right now.');
    } finally {
      setSupportTokenLoading(false);
    }
  };

  const handleCancelPlan = async () => {
    if (!canCancelPlan) return;
    if (manualReviewLocked) {
      setBillingError('Your account is under review. Billing changes are locked for now.');
      return;
    }
    const confirmed = window.confirm(
      `Cancel your ${activePlanLabel} plan at the end of the billing period? You will keep access until then.`
    );
    if (!confirmed) return;

    setCancelingPlan(true);
    setBillingMessage('');
    setBillingError('');
    try {
      const { data } = await billingAPI.cancelMySubscription();
      setBillingMessage(data?.message || 'Your plan is now set to cancel at period end.');
      await refreshUser();
    } catch (err) {
      setBillingError(err.response?.data?.detail || 'Could not cancel your subscription right now.');
    } finally {
      setCancelingPlan(false);
    }
  };

  const saveEmailPreferences = async () => {
    setEmailPreferencesSaving(true);
    setEmailPreferencesMessage('');
    setEmailPreferencesError('');
    try {
      await privacyAPI.updatePreferences(emailPreferences);
      setEmailPreferencesMessage('Email preferences saved.');
    } catch (err) {
      setEmailPreferencesError(err.response?.data?.detail || 'Email preferences could not be saved.');
    } finally {
      setEmailPreferencesSaving(false);
    }
  };

  const handleSplitResponse = async (releaseId, status) => {
    const actionKey = `${releaseId}:${status}`;
    setSplitActionKey(actionKey);
    setMessage('');
    setError('');
    try {
      await releasesAPI.respondToCollaboratorSplit(releaseId, status);
      setCollaboratorSplits((current) => current.map((invite) => (
        invite.release_id === releaseId
          ? {
              ...invite,
              split: {
                ...invite.split,
                status,
                responded_at: new Date().toISOString(),
                accepted_at: status === 'accepted' ? new Date().toISOString() : null,
                rejected_at: status === 'rejected' ? new Date().toISOString() : null,
              },
            }
          : invite
      )));
      setMessage(status === 'accepted' ? 'Collaborator split accepted.' : 'Collaborator split rejected.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not update collaborator split right now.');
    } finally {
      setSplitActionKey('');
    }
  };

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">Account Settings</h1>
          <p className="text-gray-400 mt-1">Manage your identity, brand defaults, and account security.</p>
        </div>

        <ManualReviewNotice user={user} className="mb-6" />

        <div className="grid xl:grid-cols-[1.15fr_0.85fr] gap-6">
          <section className="rounded-xl border border-white/10 bg-surface p-6">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-11 h-11 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                <User2 className="w-5 h-5 text-[#66a8ff]" />
              </div>
              <div>
                <h2 className="font-unbounded text-lg text-white">Profile</h2>
                <p className="text-sm text-gray-400">These details flow through your workspace and release defaults.</p>
              </div>
            </div>

            <form onSubmit={handleSave} className="space-y-5">
              {message && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                  {message}
                </div>
              )}
              {error && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                  {error}
                </div>
              )}

              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="legal_name" className="text-gray-300">Legal Name</Label>
                  <Input id="legal_name" value={form.legal_name} onChange={(e) => updateField('legal_name', e.target.value)} disabled={manualReviewLocked} className="mt-1 bg-surface-elevated border-white/10 text-white" />
                </div>
                <div>
                  <Label htmlFor="artist_name" className="text-gray-300">Artist Name</Label>
                  <Input id="artist_name" value={form.artist_name} onChange={(e) => updateField('artist_name', e.target.value)} disabled={manualReviewLocked} className="mt-1 bg-surface-elevated border-white/10 text-white" />
                </div>
              </div>

              <div>
                <Label htmlFor="label_name" className="text-gray-300">Label Name</Label>
                <Input
                  id="label_name"
                  value={form.label_name}
                  onChange={(e) => updateField('label_name', e.target.value)}
                  className="mt-1 bg-surface-elevated border-white/10 text-white"
                  disabled={!canManageLabelBranding || manualReviewLocked}
                />
                <p className="text-xs text-gray-500 mt-2">
                  {canManageLabelBranding
                    ? 'Label branding applies on Musician Pro, Label, API Portal, and Enterprise workflows.'
                    : 'Custom label branding is available on Musician Pro, Label, API Portal, and Enterprise plans.'}
                </p>
              </div>

              <Button type="submit" disabled={saving || manualReviewLocked} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                {saving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</> : 'Save Account Settings'}
              </Button>
            </form>
          </section>

          <div className="space-y-6">
            <section className="rounded-xl border border-white/10 bg-surface p-6">
              <div className="flex items-center gap-3 mb-5">
                <div className="w-11 h-11 rounded-lg bg-white/10 flex items-center justify-center">
                  <Mail className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2 className="font-unbounded text-lg text-white">Email Preferences</h2>
                  <p className="text-sm text-gray-400">Choose which optional TRB emails you receive.</p>
                </div>
              </div>

              {emailPreferencesLoading ? (
                <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-surface-elevated p-4 text-sm text-gray-400">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading email preferences...
                </div>
              ) : (
                <div className="space-y-3">
                  {[
                    ['release_updates', 'Release updates', 'Queue, draft, distribution, store, and release-date milestones.'],
                    ['payout_updates', 'Payout updates', 'Payout progress and completion notices.'],
                    ['team_updates', 'Team updates', 'Label role and team-access changes.'],
                    ['collaborator_updates', 'Royalty split updates', 'Split invitations, changes, and responses.'],
                    ['onboarding_emails', 'Getting started', 'Welcome and account setup guidance.'],
                    ['product_updates', 'Product updates', 'Important feature and platform news.'],
                    ['marketing_emails', 'Marketing emails', 'Optional offers and announcements.'],
                    ['research_invites', 'Research invitations', 'Optional feedback opportunities.'],
                  ].map(([key, label, copy]) => (
                    <label key={key} className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <span>
                        <span className="block text-sm font-medium text-white">{label}</span>
                        <span className="mt-1 block text-xs leading-5 text-gray-500">{copy}</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(emailPreferences[key])}
                        onChange={(event) => setEmailPreferences((current) => ({ ...current, [key]: event.target.checked }))}
                        className="h-5 w-5 shrink-0 accent-gray-200"
                      />
                    </label>
                  ))}
                  <p className="rounded-lg border border-white/10 bg-black/30 p-3 text-xs leading-5 text-gray-500">
                    Security, legal, action-required, and transactional billing emails cannot be disabled.
                  </p>
                  {emailPreferencesMessage && <p className="text-sm text-emerald-300">{emailPreferencesMessage}</p>}
                  {emailPreferencesError && <p className="text-sm text-red-300">{String(emailPreferencesError)}</p>}
                  <Button type="button" onClick={saveEmailPreferences} disabled={emailPreferencesSaving} className="bg-gray-200 text-black hover:bg-white">
                    {emailPreferencesSaving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</> : 'Save Email Preferences'}
                  </Button>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-white/10 bg-surface p-6">
              <div className="flex items-center gap-3 mb-5">
                <div className="w-11 h-11 rounded-lg bg-emerald-500/15 flex items-center justify-center">
                  <Percent className="w-5 h-5 text-emerald-300" />
                </div>
                <div>
                  <h2 className="font-unbounded text-lg text-white">Collaborator Split Invites</h2>
                  <p className="text-sm text-gray-400">Accept or reject release revenue splits tied to your email.</p>
                </div>
              </div>
              {splitLoading ? (
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-4 text-sm text-gray-400 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading split invites...
                </div>
              ) : collaboratorSplits.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-4 text-sm text-gray-400">
                  No collaborator split invites are waiting on you right now.
                </div>
              ) : (
                <div className="space-y-3">
                  {collaboratorSplits.map((invite) => {
                    const splitStatus = invite?.split?.status || 'pending';
                    const isPending = splitStatus === 'pending';
                    return (
                      <div key={`${invite.release_id}:${invite.split?.email}`} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <p className="text-white font-medium">{invite.release_title}</p>
                            <p className="text-sm text-gray-400 mt-1">{(invite.primary_artists || []).join(', ') || invite.label_name || 'The Record Base'}</p>
                            <p className="text-xs text-gray-500 mt-2">Your proposed share: {Number(invite?.split?.share_percent || 0).toFixed(2)}%</p>
                          </div>
                          <span className={`px-3 py-1 rounded-full text-xs border capitalize ${
                            splitStatus === 'accepted'
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                              : splitStatus === 'rejected'
                              ? 'border-red-500/30 bg-red-500/10 text-red-300'
                              : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                          }`}>
                            {splitStatus}
                          </span>
                        </div>
                        <div className="mt-4 flex flex-wrap gap-3">
                          <Button
                            type="button"
                            disabled={!isPending || splitActionKey === `${invite.release_id}:accepted`}
                            onClick={() => handleSplitResponse(invite.release_id, 'accepted')}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white"
                          >
                            {splitActionKey === `${invite.release_id}:accepted` ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                            Accept Split
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={!isPending || splitActionKey === `${invite.release_id}:rejected`}
                            onClick={() => handleSplitResponse(invite.release_id, 'rejected')}
                            className="border-red-500/30 bg-red-500/10 text-red-200 hover:bg-red-500/20 hover:text-white"
                          >
                            {splitActionKey === `${invite.release_id}:rejected` ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                            Reject Split
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-white/10 bg-surface p-6">
              <div className="flex items-center gap-3 mb-5">
                <div className="w-11 h-11 rounded-lg bg-white/10 flex items-center justify-center">
                  <Shield className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2 className="font-unbounded text-lg text-white">Security</h2>
                  <p className="text-sm text-gray-400">Password changes are delivered through secure email reset.</p>
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                <p className="text-sm text-gray-400 mb-1">Signed in as</p>
                <p className="text-white font-medium">{user?.email}</p>
              </div>
              <Button onClick={sendPasswordReset} disabled={passwordSending} variant="outline" className="mt-4 border-white/10 text-white hover:bg-white/5">
                {passwordSending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Sending...</> : <><KeyRound className="w-4 h-4 mr-2" /> Send Password Reset</>}
              </Button>
            </section>

            <section className="rounded-xl border border-white/10 bg-surface p-6">
              <div className="flex items-center gap-3 mb-5">
                <div className="w-11 h-11 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                  <KeyRound className="w-5 h-5 text-[#66a8ff]" />
                </div>
                <div>
                  <h2 className="font-unbounded text-lg text-white">TRB AI Support Access</h2>
                  <p className="text-sm text-gray-400">Temporarily let the TRB support GPT view safe account and release-blocker details.</p>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-surface-elevated p-4 text-sm text-gray-300">
                <p>The token is random, works only for your account, and expires automatically. Keep this TRB tab open while using the support GPT in a separate tab.</p>
              </div>

              {supportToken && (
                <div className="mt-4">
                  <Label htmlFor="trb-support-token" className="text-gray-300">Temporary Support Token</Label>
                  <div className="mt-2 flex gap-2">
                    <Input
                      id="trb-support-token"
                      value={supportToken}
                      readOnly
                      className="min-w-0 bg-surface-elevated border-white/10 text-white font-mono text-xs"
                    />
                    <Button type="button" onClick={copySupportToken} variant="outline" className="shrink-0 border-white/10 text-white hover:bg-white/5" title="Copy support token">
                      {supportTokenCopied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    </Button>
                  </div>
                  <p className="mt-2 text-xs text-gray-500">
                    {supportTokenExpiresAt ? `Expires ${new Date(supportTokenExpiresAt).toLocaleString()}. ` : ''}
                    Closing or leaving TRB revokes it immediately.
                  </p>
                </div>
              )}

              {supportTokenMessage && <p className="mt-4 text-sm text-emerald-300">{supportTokenMessage}</p>}
              {supportTokenError && <p className="mt-4 text-sm text-red-300">{supportTokenError}</p>}

              <div className="mt-4 flex flex-wrap gap-3">
                <Button type="button" onClick={generateSupportToken} disabled={supportTokenLoading} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                  {supportTokenLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
                  {supportToken ? 'Generate New Token' : 'Generate Support Token'}
                </Button>
                {supportToken && (
                  <Button type="button" onClick={revokeSupportToken} disabled={supportTokenLoading} variant="outline" className="border-red-500/30 bg-red-500/10 text-red-200 hover:bg-red-500/20 hover:text-white">
                    <Trash2 className="w-4 h-4 mr-2" />
                    Revoke
                  </Button>
                )}
                <a
                  href="https://chatgpt.com/g/g-6a4fdab8d4708191832c1065f0b90609-customer-support-agent"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/5"
                >
                  Open Support GPT
                  <ExternalLink className="w-4 h-4 ml-2" />
                </a>
              </div>
            </section>

            <section className="rounded-xl border border-white/10 bg-surface p-6">
              <div className="flex items-center gap-3 mb-5">
                <div className="w-11 h-11 rounded-lg bg-amber-500/15 flex items-center justify-center">
                  <Shield className="w-5 h-5 text-amber-200" />
                </div>
                <div>
                  <h2 className="font-unbounded text-lg text-white">Account Standing</h2>
                  <p className="text-sm text-gray-400">View policy status, appeal history, and accepted legal updates.</p>
                </div>
              </div>
              <a
                href="/account-standing"
                className="inline-flex items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm font-medium text-amber-100 hover:bg-amber-500/20"
              >
                Open Account Standing
              </a>
            </section>

            <section className="rounded-xl border border-white/10 bg-surface p-6">
              <div className="flex items-center gap-3 mb-5">
                <div className="w-11 h-11 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                  <Building2 className="w-5 h-5 text-[#66a8ff]" />
                </div>
                <div>
                  <h2 className="font-unbounded text-lg text-white">Workspace Snapshot</h2>
                  <p className="text-sm text-gray-400">Quick account context for ops and branding.</p>
                </div>
              </div>
              <div className="space-y-3">
                {[
                  ['Plan', formatPlanName(getEffectivePlan(user) || 'artist')],
                  ['Role', (user?.role || '').replace(/_/g, ' ') || 'label owner'],
                  ['Artist Identity', user?.artist_name || 'Not set'],
                  ['Label Identity', user?.label_name || 'Not set'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-3 flex items-center justify-between gap-4">
                    <span className="text-sm text-gray-500">{label}</span>
                    <span className="text-sm text-white text-right">{value}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-sm text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                Keep this page updated so your releases, branding previews, and operator context stay clean.
              </div>
            </section>

            <section className="rounded-xl border border-white/10 bg-surface p-6">
              <div className="flex items-center gap-3 mb-5">
                <div className="w-11 h-11 rounded-lg bg-amber-500/15 flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-amber-200" />
                </div>
                <div>
                  <h2 className="font-unbounded text-lg text-white">Applications & Waitlist</h2>
                  <p className="text-sm text-gray-400">Track plan, API Portal, and enterprise requests from your account.</p>
                </div>
              </div>
              {inquiries.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-4 text-sm text-gray-400">
                  You have not submitted any plan applications yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {inquiries.map((inquiry) => (
                    <div key={inquiry.id} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-3">
                      <div className="flex items-center justify-between gap-4">
                        <p className="text-white font-medium capitalize">{(inquiry.plan_type || 'plan').replace(/_/g, ' ')} Application</p>
                        <span className="px-3 py-1 rounded-full text-xs border border-[#0070f3]/20 bg-[#0070f3]/10 text-[#66a8ff] capitalize">
                          {inquiry.status || 'pending'}
                        </span>
                      </div>
                      <p className="text-sm text-gray-400 mt-2">{inquiry.description}</p>
                      <p className="text-xs text-gray-500 mt-2">{inquiry.created_at ? new Date(inquiry.created_at).toLocaleString() : ''}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {showPlanCancellation && (
              <section className="rounded-xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-11 h-11 rounded-lg bg-red-500/15 flex items-center justify-center">
                    <Shield className="w-5 h-5 text-red-200" />
                  </div>
                  <div>
                    <h2 className="font-unbounded text-lg text-white">Cancel Plan</h2>
                    <p className="text-sm text-gray-400">
                      Self-serve paid plans can be canceled from here without opening an admin ticket.
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-4">
                  <p className="text-sm text-red-100">
                    Canceling your {activePlanLabel} plan will keep your current tools active until the end of the billing period.
                  </p>
                  <p className="text-xs text-red-200/80 mt-2">
                    If you already see a canceling status, the plan is scheduled to end on the date shown in Billing Center.
                  </p>
                </div>

                {billingMessage && (
                  <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                    {billingMessage}
                  </div>
                )}
                {billingError && (
                  <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                    {billingError}
                  </div>
                )}

                <Button
                  type="button"
                  onClick={handleCancelPlan}
                  disabled={manualReviewLocked || cancelingPlan || isCanceling}
                  variant="outline"
                  className="mt-4 border-red-500/30 bg-red-500/10 text-red-200 hover:bg-red-500/20 hover:text-white"
                >
                  {cancelingPlan ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Canceling...
                    </>
                  ) : isCanceling ? (
                    'Cancellation Scheduled'
                  ) : (
                    'Cancel Plan'
                  )}
                </Button>
              </section>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
