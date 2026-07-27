import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AudioWaveform, Check, Crown, Download, Headphones, Loader2, SlidersHorizontal, Upload } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { masteringAPI, paymentsAPI } from '../lib/api';

const INTENSITIES = [
  { value: 'low', label: 'Low', detail: 'Open and dynamic' },
  { value: 'medium', label: 'Medium', detail: 'Balanced and polished' },
  { value: 'high', label: 'High', detail: 'Loud and compressed' },
];

const EQ_OPTIONS = [
  { value: 'brighter', label: 'Brighter' },
  { value: 'bright', label: 'Bright' },
  { value: 'neutral', label: 'Neutral' },
  { value: 'warm', label: 'Warm' },
  { value: 'warmer', label: 'Warmer' },
];

const WAVEFORM = [18, 32, 48, 26, 62, 38, 70, 46, 30, 58, 76, 42, 66, 28, 52, 72, 36, 60, 44, 78, 50, 32, 64, 40, 56, 74, 34, 68, 46, 26, 54, 70, 38, 62, 48, 76, 42, 58, 30, 66, 52, 72, 36, 60, 44, 78, 50, 34];

function formatMoney(cents) {
  return `$${(Number(cents || 0) / 100).toFixed(0)}`;
}

function formatDate(value) {
  if (!value) return '';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString();
}

function formatSampleRate(value) {
  const hz = Number(value || 0);
  if (!hz) return '';
  return `${Number.isInteger(hz / 1000) ? hz / 1000 : (hz / 1000).toFixed(1)} kHz`;
}

function Waveform({ mastered = false }) {
  return (
    <div className="flex h-24 items-center gap-[3px] overflow-hidden rounded-xl border border-white/10 bg-black px-4" aria-hidden="true">
      {WAVEFORM.map((height, index) => (
        <span
          key={index}
          className={mastered ? 'w-1 shrink-0 rounded-full bg-white' : 'w-1 shrink-0 rounded-full bg-gray-600'}
          style={{ height: `${Math.min(88, mastered ? height * 1.12 : height)}%`, opacity: 0.58 + ((index % 4) * 0.1) }}
        />
      ))}
    </div>
  );
}

function JobAudio({ job, version }) {
  const mastered = version === 'mastered';
  const src = mastered ? job.mastered_preview_url : job.original_preview_url;
  return (
    <div className={`rounded-2xl border p-5 ${mastered ? 'border-white/20 bg-white/[0.06]' : 'border-white/10 bg-[#111]'}`}>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-500">{mastered ? 'TRB Master' : 'Source Mix'}</p>
          <p className="mt-1 font-medium text-white">{mastered ? `${job.intensity} · ${job.eq}` : 'Original audio'}</p>
        </div>
        {mastered && <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-black">Mastered</span>}
      </div>
      <Waveform mastered={mastered} />
      <audio key={src} controls preload="metadata" src={src} className="mt-4 w-full" />
      <p className="mt-3 text-xs text-gray-500">30-second secure preview</p>
    </div>
  );
}

export default function Mastering() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [file, setFile] = useState(null);
  const [intensity, setIntensity] = useState('medium');
  const [eq, setEq] = useState('neutral');
  const [activeJobId, setActiveJobId] = useState(searchParams.get('job') || '');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [checkoutBusy, setCheckoutBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const fileInputRef = useRef(null);

  const loadDashboard = useCallback(async () => {
    const { data } = await masteringAPI.getDashboard();
    setDashboard(data);
    setActiveJobId((current) => current || data.jobs?.[0]?.id || '');
    return data;
  }, []);

  useEffect(() => {
    loadDashboard().catch((err) => setError(err.response?.data?.detail || 'Unable to load mastering.')).finally(() => setLoading(false));
  }, [loadDashboard]);

  useEffect(() => {
    const sessionId = searchParams.get('session_id');
    if (!sessionId) return undefined;
    let stopped = false;
    let attempts = 0;
    const confirmPayment = async () => {
      try {
        const { data } = await paymentsAPI.checkStatus(sessionId);
        if (stopped) return;
        if (data.payment_status === 'paid' || data.transaction_payment_status === 'paid') {
          await loadDashboard();
          setMessage(data.purpose === 'mastering_unlimited'
            ? 'Unlimited mastering is active for the next year.'
            : 'Your mastered WAV is unlocked and ready to download.');
          const next = new URLSearchParams(searchParams);
          next.delete('session_id');
          next.delete('purchase');
          setSearchParams(next, { replace: true });
          return;
        }
        attempts += 1;
        if (attempts < 10) window.setTimeout(confirmPayment, 1800);
        else setError('Payment is still being confirmed. Refresh this page in a moment.');
      } catch (err) {
        setError(err.response?.data?.detail || 'Unable to confirm the mastering payment.');
      }
    };
    confirmPayment();
    return () => { stopped = true; };
  }, [loadDashboard, searchParams, setSearchParams]);

  const activeJob = useMemo(
    () => dashboard?.jobs?.find((job) => job.id === activeJobId) || dashboard?.jobs?.[0] || null,
    [activeJobId, dashboard?.jobs],
  );
  const admPreflight = activeJob?.apple_digital_master_preflight;

  useEffect(() => {
    const admRetrying = activeJob?.apple_digital_master_source_eligible === true
      && ['tools_unavailable', 'encoder_unavailable', 'retrying'].includes(activeJob?.apple_digital_master_preflight?.status)
      && (activeJob?.apple_digital_master_preflight?.status === 'retrying'
        || Number(activeJob?.apple_digital_master_preflight?.retry_count || 0) < 3);
    if (!activeJob || (!['queued', 'processing'].includes(activeJob.status) && !admRetrying)) return undefined;
    const timer = window.setInterval(() => {
      loadDashboard().catch(() => {});
    }, 2500);
    return () => window.clearInterval(timer);
  }, [activeJob, loadDashboard]);

  const selectFile = (selected) => {
    if (!selected) return;
    const extension = selected.name.split('.').pop()?.toLowerCase();
    if (!['wav', 'flac', 'mp3', 'm4a', 'aif', 'aiff'].includes(extension)) {
      setError('Choose a WAV, FLAC, MP3, M4A, AIF, or AIFF file.');
      return;
    }
    setFile(selected);
    setError('');
  };

  const startMastering = async () => {
    if (!file) {
      setError('Choose a song first.');
      return;
    }
    setUploading(true);
    setUploadProgress(0);
    setError('');
    setMessage('');
    try {
      const { data } = await masteringAPI.createJob(file, intensity, eq, (event) => {
        if (event.total) setUploadProgress(Math.round((event.loaded / event.total) * 100));
      });
      setActiveJobId(data.job.id);
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadDashboard();
      setMessage('Your song is processing. The A/B preview will appear here when it is ready.');
    } catch (err) {
      setError(err.response?.data?.detail || 'The mastering job could not be started.');
    } finally {
      setUploading(false);
    }
  };

  const checkout = async (purchaseType, jobId = '') => {
    setCheckoutBusy(`${purchaseType}:${jobId}`);
    setError('');
    try {
      const { data } = await paymentsAPI.createMasteringCheckout(window.location.origin, purchaseType, jobId);
      window.location.assign(data.url);
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to open mastering checkout.');
      setCheckoutBusy('');
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <section className="overflow-hidden rounded-3xl border border-white/10 bg-[#0d0d0d]">
          <div className="grid gap-8 border-b border-white/10 p-7 lg:grid-cols-[1fr_360px] lg:p-10">
            <div>
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-gray-300">
                <AudioWaveform className="h-4 w-4" /> TRB Mastering
              </div>
              <h1 className="max-w-3xl font-unbounded text-3xl font-bold leading-tight text-white sm:text-5xl">Make your mix release-ready.</h1>
              <p className="mt-5 max-w-2xl text-base leading-7 text-gray-400">Upload a song, choose the sound, compare the original and mastered previews, then download a 24-bit WAV at the source's native Apple-supported sample rate.</p>
              <p className="mt-3 text-sm text-gray-500">Automated mastering improves level, tonal balance, and dynamics. It does not replace a human mastering engineer for complex mix problems.</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">Unlimited</p>
                  {dashboard?.free_access ? (
                    <p className="mt-2 text-3xl font-bold text-white">Included</p>
                  ) : (
                    <p className="mt-2 text-3xl font-bold text-white">{formatMoney(dashboard?.annual_price_cents || 1000)}<span className="text-sm font-normal text-gray-500">/year</span></p>
                  )}
                </div>
                <Crown className="h-6 w-6 text-gray-300" />
              </div>
              <p className="mt-4 text-sm leading-6 text-gray-400">{dashboard?.free_access ? 'Free unlimited AI Mastering was added to this account by The Record Base.' : 'Master unlimited songs for every artist on this account.'}</p>
              {dashboard?.unlimited_active ? (
                <div className="mt-5 flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                  <Check className="h-4 w-4" /> Active{dashboard.unlimited_current_period_end ? ` through ${formatDate(dashboard.unlimited_current_period_end)}` : ''}
                </div>
              ) : (
                <Button onClick={() => checkout('annual')} disabled={Boolean(checkoutBusy)} className="mt-5 w-full bg-white text-black hover:bg-gray-200">
                  {checkoutBusy === 'annual:' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Crown className="mr-2 h-4 w-4" />}
                  Get unlimited mastering
                </Button>
              )}
              {!dashboard?.free_access && <p className="mt-3 text-center text-xs text-gray-600">Or {formatMoney(dashboard?.per_song_price_cents || 500)} per song</p>}
            </div>
          </div>

          <div className="grid gap-8 p-7 lg:grid-cols-[360px_1fr] lg:p-10">
            <div className="space-y-6">
              <div>
                <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-white"><Upload className="h-4 w-4" /> 1. Choose your mix</p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => { event.preventDefault(); selectFile(event.dataTransfer.files?.[0]); }}
                  className="flex min-h-36 w-full flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-black px-5 text-center transition hover:border-white/40 hover:bg-white/[0.03]"
                >
                  <Headphones className="mb-3 h-7 w-7 text-gray-400" />
                  <span className="text-sm font-medium text-white">{file?.name || 'Drop audio here or choose a file'}</span>
                  <span className="mt-2 text-xs text-gray-500">WAV, FLAC, MP3, M4A or AIFF</span>
                  <span className="mt-1 text-[11px] text-gray-600">For Apple source-profile eligibility: stereo, lossless, 24-bit, 44.1–192 kHz</span>
                </button>
                <input ref={fileInputRef} type="file" accept=".wav,.flac,.mp3,.m4a,.aif,.aiff,audio/*" className="hidden" onChange={(event) => selectFile(event.target.files?.[0])} />
              </div>

              <div>
                <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-white"><SlidersHorizontal className="h-4 w-4" /> 2. Intensity</p>
                <div className="grid gap-2">
                  {INTENSITIES.map((option) => (
                    <button key={option.value} type="button" onClick={() => setIntensity(option.value)} className={`rounded-xl border px-4 py-3 text-left ${intensity === option.value ? 'border-white bg-white text-black' : 'border-white/10 bg-black text-white hover:border-white/25'}`}>
                      <span className="block text-sm font-semibold">{option.label}</span>
                      <span className={`text-xs ${intensity === option.value ? 'text-gray-600' : 'text-gray-500'}`}>{option.detail}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-3 text-sm font-semibold text-white">3. EQ tone</p>
                <div className="grid grid-cols-3 gap-2">
                  {EQ_OPTIONS.map((option) => (
                    <button key={option.value} type="button" onClick={() => setEq(option.value)} className={`rounded-lg border px-2 py-2 text-xs font-medium ${eq === option.value ? 'border-white bg-white text-black' : 'border-white/10 bg-black text-gray-400 hover:text-white'}`}>
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <Button onClick={startMastering} disabled={!file || uploading} className="h-12 w-full bg-white font-bold text-black hover:bg-gray-200">
                {uploading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Uploading {uploadProgress}%</> : <><AudioWaveform className="mr-2 h-4 w-4" /> Master my song</>}
              </Button>
            </div>

            <div>
              {error && <div className="mb-5 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</div>}
              {message && <div className="mb-5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{message}</div>}

              {!activeJob && !loading && (
                <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-black text-center">
                  <AudioWaveform className="mb-4 h-10 w-10 text-gray-600" />
                  <h2 className="font-unbounded text-xl font-bold text-white">Your A/B preview appears here</h2>
                  <p className="mt-2 max-w-sm text-sm leading-6 text-gray-500">Choose a mix and mastering style to hear the difference before paying.</p>
                </div>
              )}

              {['queued', 'processing'].includes(activeJob?.status) && (
                <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-black text-center">
                  <Loader2 className="mb-5 h-10 w-10 animate-spin text-white" />
                  <h2 className="font-unbounded text-xl font-bold text-white">
                    {activeJob.status === 'queued' ? `Queued: ${activeJob.filename}` : `Mastering ${activeJob.filename}`}
                  </h2>
                  <p className="mt-3 max-w-md text-sm leading-6 text-gray-500">
                    {activeJob.status === 'queued'
                      ? 'Your song is waiting for the low-impact mastering worker. You can leave this page and come back later.'
                      : 'Balancing tone, controlling dynamics, setting streaming loudness, and creating your previews.'}
                  </p>
                </div>
              )}

              {activeJob?.status === 'failed' && (
                <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-6 text-red-200">
                  <h2 className="font-semibold">This mastering job failed</h2>
                  <p className="mt-2 text-sm opacity-80">{activeJob.error || 'Try another audio file.'}</p>
                </div>
              )}

              {activeJob?.status === 'ready' && (
                <div>
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-xs uppercase tracking-[0.16em] text-gray-500">Now comparing</p>
                      <h2 className="mt-1 text-xl font-bold text-white">{activeJob.filename}</h2>
                    </div>
                    {activeJob.can_download ? (
                      <a href={activeJob.download_url}>
                        <Button className="bg-white text-black hover:bg-gray-200"><Download className="mr-2 h-4 w-4" /> Download 24-bit WAV</Button>
                      </a>
                    ) : (
                      <Button onClick={() => checkout('song', activeJob.id)} disabled={Boolean(checkoutBusy)} className="bg-white text-black hover:bg-gray-200">
                        {checkoutBusy === `song:${activeJob.id}` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                        Unlock for {formatMoney(dashboard?.per_song_price_cents || 500)}
                      </Button>
                    )}
                  </div>
                  <div className="grid gap-4 xl:grid-cols-2">
                    <JobAudio job={activeJob} version="original" />
                    <JobAudio job={activeJob} version="mastered" />
                  </div>
                  <div className={`mt-4 rounded-xl border px-4 py-3 text-sm ${admPreflight?.passed ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-200' : 'border-white/10 bg-white/[0.03] text-gray-400'}`}>
                    {admPreflight?.passed
                      ? `ADM terminal preflight passed · 24-bit ${formatSampleRate(activeJob.output_sample_rate_hz)} WAV · Apple 256 kbps AAC audition and PCM/AAC clipping checks passed.`
                      : admPreflight?.status === 'retrying'
                        ? 'ADM compatibility preflight is running automatically…'
                      : admPreflight?.compatibility_passed
                        ? `ADM compatibility preflight passed · 24-bit ${formatSampleRate(activeJob.output_sample_rate_hz)} WAV · 256 kbps AAC decoded true peak ${admPreflight.true_peak_dbfs ?? 'below 0'} dBFS. Apple-native AAC audition is still required for official ADM delivery.`
                      : activeJob.apple_digital_master_source_eligible === true && ['tools_unavailable', 'encoder_unavailable'].includes(admPreflight?.status)
                        ? `Apple source profile eligible · 24-bit ${formatSampleRate(activeJob.output_sample_rate_hz)} WAV. ADM terminal preflight is pending because an Apple terminal tool or the Apple AAC encoder is unavailable on the mastering worker.`
                        : activeJob.apple_digital_master_source_eligible === true && admPreflight?.status === 'failed'
                          ? `ADM terminal preflight failed: ${admPreflight.message || 'The Apple AAC audition did not pass.'}`
                      : activeJob.apple_digital_master_source_eligible === false
                        ? `24-bit ${formatSampleRate(activeJob.output_sample_rate_hz)} WAV. The uploaded source was not a stereo, lossless 24-bit file at an Apple-supported native sample rate, so this master is not marked Apple Digital Masters eligible.`
                        : 'Apple Digital Masters source eligibility was not analyzed for this older master.'}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {dashboard?.jobs?.length > 0 && (
          <section className="mt-8 rounded-3xl border border-white/10 bg-[#0d0d0d] p-7">
            <h2 className="font-unbounded text-xl font-bold text-white">My mastered tracks</h2>
            <div className="mt-5 divide-y divide-white/10">
              {dashboard.jobs.map((job) => (
                <button key={job.id} type="button" onClick={() => setActiveJobId(job.id)} className="flex w-full items-center justify-between gap-4 py-4 text-left">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-white">{job.filename}</p>
                    <p className="mt-1 text-xs capitalize text-gray-500">{job.intensity} intensity · {job.eq} EQ · {job.status}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {job.can_download && <span className="hidden text-xs text-emerald-300 sm:inline">Download ready</span>}
                    <span className="text-sm text-gray-500">{formatDate(job.created_at)}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </Layout>
  );
}
