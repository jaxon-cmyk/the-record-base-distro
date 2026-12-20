import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, Building2, CalendarDays, CheckCircle2, Disc3, Download, FileText, FileUp, Loader2, RefreshCw, Shield, Sparkles, TrendingUp, Upload } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';

const chromaprintImportTemplateHeaders = [
  'title',
  'artist',
  'audio_filename',
  'release_title',
  'track_number',
  'isrc',
  'upc',
  'source_id',
  'notes',
];

const chromaprintImportTemplateRow = [
  'Popular Song',
  'Artist Name',
  'popular-song.mp3',
  'Popular Pack',
  '1',
  'USABC2400001',
  '123456789012',
  'track-001',
  'Replace with real release notes if needed',
];

const songMetadataImportTemplateHeaders = [
  'release title',
  'primary artist',
  'release date',
  'track title',
  'track version',
  'track number',
  'upc',
  'isrc',
  'featured artists',
  'genre',
  'language',
  'explicit',
  'track songwriter names',
  'track credit entries',
  'internal notes',
];

const songMetadataImportTemplateRow = [
  'Popular Song',
  'Artist Name',
  '2026-04-24',
  'Popular Song',
  'Radio Edit',
  '1',
  '123456789012',
  'USABC2400001',
  'Featured Artist',
  'Pop',
  'English',
  'false',
  'Writer One, Writer Two',
  'Writer One (Composer), Writer Two (Producer)',
  'Replace with release notes if needed',
];

const isrcCatalogTemplateHeaders = [
  'User Email',
  'Release ID',
  'Catalog Number',
  'UPC',
  'Primary Artist',
  'Release Title',
  'Release Date',
  'Track Listing',
  'Track ID',
  'Track Title',
  'Track Version',
  'ISRC',
  'Release Link',
];

const isrcCatalogTemplateRows = [
  [
    'artist@example.com',
    '1052564',
    'TOOLOST3001052564',
    '672896051864',
    'Daniel Mennenga',
    'Hard Times (Faith)',
    '2026-04-10',
    '1',
    '1977403778',
    'Hard Times (Faith)',
    '',
    'QZTB32668768',
    'https://too.fm/96pamze',
  ],
  [
    'artist@example.com',
    '1052564',
    'TOOLOST3001052564',
    '672896051864',
    'Daniel Mennenga',
    'Hard Times (Faith)',
    '2026-04-10',
    '2',
    '1977403779',
    'No Good In The Head',
    '',
    'Not Assigned',
    'https://too.fm/96pamze',
  ],
];

const royaltyImportTemplateHeaders = [
  'period',
  'description',
  'isrc',
  'upc',
  'net amount',
];

const royaltyImportTemplateRows = [
  ['2026-01', 'Jaxon West Test Royalties - Spotify Streams', 'QZTBB2567132', '199516531785', '1.00'],
  ['2026-01', 'Jaxon West Test Royalties - Apple Music Streams', 'QZTBB2567132', '199516531785', '1.00'],
];

const spotifyStreamTemplateHeaders = [
  'song name',
  'artist name',
  'isrc',
  'streams',
];

const spotifyStreamTemplateRow = [
  'Warning',
  'Jeremiah Branham, Echoes of Eden',
  'QT4K32621358',
  '1',
];

function csvEscape(value) {
  const text = `${value ?? ''}`;
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function formatMoney(value) {
  return `$${Number(value || 0).toFixed(2)}`;
}

function formatStreamRate(value) {
  return `$${Number(value || 0).toFixed(4)}`;
}

function getUsageSummaryLabel(sourceFormat) {
  if (!sourceFormat) return 'Royalty Statement';
  if (sourceFormat === 'spotify_stream_export') return 'Spotify Usage Summary';
  if (!sourceFormat.startsWith('usage_summary_')) return 'Royalty Statement';
  const platform = sourceFormat.replace('usage_summary_', '');
  const labels = {
    spotify: 'Spotify',
    deezer: 'Deezer',
    meta: 'Meta',
    tiktok: 'TikTok',
    'apple music': 'Apple Music',
    shazam: 'Shazam',
  };
  return `${labels[platform] || platform} Usage Summary`;
}

function getUsageSummaryRateLabel(sourceFormat) {
  if (!sourceFormat) return 'per stream';
  if (sourceFormat === 'spotify_stream_export' || sourceFormat.startsWith('usage_summary_')) return 'per usage';
  return 'per stream';
}

function downloadChromaprintTemplate() {
  const rows = [
    chromaprintImportTemplateHeaders,
    chromaprintImportTemplateRow,
  ];
  const csv = rows.map((row) => row.map(csvEscape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'chromaprint-import-template.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function downloadSongMetadataTemplate() {
  const rows = [
    songMetadataImportTemplateHeaders,
    songMetadataImportTemplateRow,
  ];
  const csv = rows.map((row) => row.map(csvEscape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'song-metadata-sync-template.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function downloadIsrcCatalogTemplate() {
  const rows = [
    isrcCatalogTemplateHeaders,
    ...isrcCatalogTemplateRows,
  ];
  const csv = rows.map((row) => row.map(csvEscape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'isrc-catalog-sync-template.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function downloadRoyaltyImportTemplate() {
  const rows = [
    royaltyImportTemplateHeaders,
    ...royaltyImportTemplateRows,
  ];
  const csv = rows.map((row) => row.map(csvEscape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'stream-royalty-import-template.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function downloadSpotifyStreamTemplate() {
  const rows = [
    spotifyStreamTemplateHeaders,
    spotifyStreamTemplateRow,
  ];
  const csv = rows.map((row) => row.map(csvEscape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'spotify-stream-import-template.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function AdminBoardroom() {
  const location = useLocation();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dailyBriefing, setDailyBriefing] = useState(null);
  const [dailyBriefingLoading, setDailyBriefingLoading] = useState(true);
  const [dailyBriefingError, setDailyBriefingError] = useState('');
  const [chromaprintLoading, setChromaprintLoading] = useState(false);
  const [chromaprintResult, setChromaprintResult] = useState(null);
  const [chromaprintCatalog, setChromaprintCatalog] = useState([]);
  const [chromaprintCatalogLoading, setChromaprintCatalogLoading] = useState(true);
  const [importCsvFile, setImportCsvFile] = useState(null);
  const [importArchiveFile, setImportArchiveFile] = useState(null);
  const [importPreview, setImportPreview] = useState(null);
  const [importLoading, setImportLoading] = useState(false);
  const [importPreviewLoading, setImportPreviewLoading] = useState(false);
  const [importError, setImportError] = useState('');
  const [metadataImportFile, setMetadataImportFile] = useState(null);
  const [metadataImportPreview, setMetadataImportPreview] = useState(null);
  const [metadataImportLoading, setMetadataImportLoading] = useState(false);
  const [metadataImportPreviewLoading, setMetadataImportPreviewLoading] = useState(false);
  const [metadataImportError, setMetadataImportError] = useState('');
  const [isrcImportFile, setIsrcImportFile] = useState(null);
  const [isrcImportPreview, setIsrcImportPreview] = useState(null);
  const [isrcImportLoading, setIsrcImportLoading] = useState(false);
  const [isrcImportPreviewLoading, setIsrcImportPreviewLoading] = useState(false);
  const [isrcImportError, setIsrcImportError] = useState('');
  const [royaltyImportFile, setRoyaltyImportFile] = useState(null);
  const [royaltyImportResult, setRoyaltyImportResult] = useState(null);
  const [royaltyImportLoading, setRoyaltyImportLoading] = useState(false);
  const [royaltyImportSampleLoading, setRoyaltyImportSampleLoading] = useState(false);
  const [royaltyImportError, setRoyaltyImportError] = useState('');

  useEffect(() => {
    if (loading || location.hash !== '#royalty-streams') return;
    if (!window.location.hostname.startsWith('admin.')) return;
    document.getElementById('royalty-streams')?.scrollIntoView({ block: 'start' });
  }, [loading, location.hash]);

  const royaltyFileInputRef = useRef(null);

  useEffect(() => {
    loadBoardroom(true);
    loadDailyBriefing(false);
  }, []);

  const loadDailyBriefing = async (refresh = false) => {
    setDailyBriefingLoading(true);
    setDailyBriefingError('');
    try {
      const { data: briefing } = await adminAPI.getBoardroomDailyBriefing(refresh);
      setDailyBriefing(briefing);
    } catch (err) {
      setDailyBriefingError(err.response?.data?.detail || 'Failed to load today’s AI briefing.');
    } finally {
      setDailyBriefingLoading(false);
    }
  };

  const loadBoardroom = async (showPageLoading = false) => {
    if (showPageLoading) {
      setLoading(true);
    }
    setError('');
    try {
      const [{ data: boardroom }, { data: catalog }] = await Promise.all([
        adminAPI.getBoardroom(),
        adminAPI.getChromaprintCatalog(5000),
      ]);
      setData(boardroom);
      setChromaprintCatalog(Array.isArray(catalog?.items) ? catalog.items : []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load boardroom data.');
    } finally {
      if (showPageLoading) {
        setLoading(false);
      }
      setChromaprintCatalogLoading(false);
    }
  };

  const handleFetchChromaprint = async () => {
    setChromaprintLoading(true);
    setError('');
    setChromaprintResult(null);
    try {
      const { data: result } = await adminAPI.fetchChromaprintCatalog();
      setChromaprintResult(result);
      setChromaprintCatalogLoading(true);
      await loadBoardroom(false);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to fetch Chromaprint catalog.');
    } finally {
      setChromaprintLoading(false);
    }
  };

  const handlePreviewImport = async () => {
    if (!importCsvFile || !importArchiveFile) {
      setImportError('Choose both a CSV file and a ZIP archive.');
      return;
    }
    setImportPreviewLoading(true);
    setImportError('');
    try {
      const { data } = await adminAPI.previewChromaprintImport(importCsvFile, importArchiveFile);
      setImportPreview(data);
    } catch (err) {
      setImportError(err.response?.data?.detail || 'Failed to preview the Chromaprint import.');
    } finally {
      setImportPreviewLoading(false);
    }
  };

  const handleRunImport = async () => {
    if (!importCsvFile || !importArchiveFile) {
      setImportError('Choose both a CSV file and a ZIP archive.');
      return;
    }
    setImportLoading(true);
    setImportError('');
    try {
      const { data } = await adminAPI.importChromaprintLibrary(importCsvFile, importArchiveFile);
      setImportPreview(data);
      setChromaprintCatalogLoading(true);
      await loadBoardroom(false);
    } catch (err) {
      setImportError(err.response?.data?.detail || 'Failed to import the Chromaprint library.');
    } finally {
      setImportLoading(false);
    }
  };

  const handleLoadRoyaltySample = async (shouldDownload = false) => {
    setRoyaltyImportSampleLoading(true);
    setRoyaltyImportError('');
    try {
      const { data, headers } = await adminAPI.getBoardroomRoyaltyReportSample();
      const contentType = headers['content-type'] || 'text/csv';
      const file = new File([data], 'jaxon_fake_earnings_report.csv', { type: contentType });
      setRoyaltyImportFile(file);

      if (shouldDownload) {
        const url = window.URL.createObjectURL(data);
        const link = document.createElement('a');
        link.href = url;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
      }
    } catch (err) {
      setRoyaltyImportError(err.response?.data?.detail || 'Failed to load the sample royalty report.');
    } finally {
      setRoyaltyImportSampleLoading(false);
    }
  };

  const handleRoyaltyUpload = async () => {
    if (!royaltyImportFile) return;
    setRoyaltyImportLoading(true);
    setRoyaltyImportError('');
    setRoyaltyImportResult(null);
    try {
      const { data } = await adminAPI.uploadBoardroomRoyaltyReport(royaltyImportFile);
      setRoyaltyImportResult(data);
      setRoyaltyImportFile(null);
      if (royaltyFileInputRef.current) {
        royaltyFileInputRef.current.value = '';
      }
    } catch (err) {
      setRoyaltyImportError(err.response?.data?.detail || 'Failed to process the royalty report.');
    } finally {
      setRoyaltyImportLoading(false);
    }
  };

  const runSongMetadataImport = async (applyUpdates = false) => {
    if (!metadataImportFile) {
      setMetadataImportError('Choose a CSV file first.');
      return;
    }
    if (metadataImportFile.name && !metadataImportFile.name.toLowerCase().endsWith('.csv')) {
      setMetadataImportError('Export the sheet as CSV first. Numbers files are not supported directly.');
      return;
    }

    if (applyUpdates) {
      setMetadataImportLoading(true);
    } else {
      setMetadataImportPreviewLoading(true);
    }
    setMetadataImportError('');

    try {
      const { data } = await adminAPI.importSongMetadata(metadataImportFile, applyUpdates);
      setMetadataImportPreview(data);
    } catch (err) {
      setMetadataImportError(err.response?.data?.detail || 'Failed to import song metadata.');
    } finally {
      if (applyUpdates) {
        setMetadataImportLoading(false);
      } else {
        setMetadataImportPreviewLoading(false);
      }
    }
  };

  const runIsrcCatalogImport = async (applyUpdates = false) => {
    if (!isrcImportFile) {
      setIsrcImportError('Choose a CSV file first.');
      return;
    }
    if (isrcImportFile.name && !isrcImportFile.name.toLowerCase().endsWith('.csv')) {
      setIsrcImportError('Export the catalog file as CSV first.');
      return;
    }

    if (applyUpdates) {
      setIsrcImportLoading(true);
    } else {
      setIsrcImportPreviewLoading(true);
    }
    setIsrcImportError('');

    try {
      const { data } = applyUpdates
        ? await adminAPI.importBoardroomIsrcCatalog(isrcImportFile)
        : await adminAPI.previewBoardroomIsrcImport(isrcImportFile);
      setIsrcImportPreview(data);
    } catch (err) {
      setIsrcImportError(err.response?.data?.detail || 'Failed to process the ISRC catalog sync.');
    } finally {
      if (applyUpdates) {
        setIsrcImportLoading(false);
      } else {
        setIsrcImportPreviewLoading(false);
      }
    }
  };

  const revenueCards = [
    { label: 'Users', value: data?.revenue?.total_users || 0, icon: Building2, tone: 'text-[#66a8ff]' },
    { label: 'Releases', value: data?.revenue?.total_releases || 0, icon: TrendingUp, tone: 'text-emerald-300' },
    { label: 'Pending Withdrawals', value: data?.revenue?.pending_withdrawals || 0, icon: Shield, tone: 'text-amber-300' },
    { label: 'Compliance Verified', value: data?.compliance?.verified || 0, icon: CheckCircle2, tone: 'text-emerald-300' },
  ];

  const briefingMetrics = dailyBriefing?.metrics || {};
  const dailyMetricCards = [
    { label: 'Release submissions', value: briefingMetrics.activity?.releases_submitted || 0 },
    { label: 'Approved today', value: briefingMetrics.activity?.releases_approved || 0 },
    { label: 'New users', value: briefingMetrics.activity?.new_users || 0 },
    { label: 'New tickets', value: briefingMetrics.activity?.support_tickets || 0 },
    { label: 'Release queue', value: briefingMetrics.backlog?.release_queue || 0 },
    { label: 'Risk items', value: briefingMetrics.backlog?.release_risks || 0 },
    { label: 'Open support', value: briefingMetrics.backlog?.open_support_tickets || 0 },
    { label: 'Safety actions', value: briefingMetrics.activity?.safety_actions || 0 },
  ];

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <p className="text-xs uppercase tracking-[0.25em] text-[#66a8ff] mb-2">Levels 8 to 10</p>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <h1 className="font-unbounded text-3xl font-bold text-white">Overview</h1>
              <p className="text-gray-400 mt-2">Aggregate control view for leadership and operations oversight.</p>
            </div>
            <Link to="/admin/boardroom/documents" className="inline-flex items-center justify-center rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-4 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/20">
              <FileText className="mr-2 h-4 w-4" />
              Staff &amp; Policy Documents
            </Link>
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : (
          <>
            <section className="mb-8 overflow-hidden rounded-2xl border border-white/10 bg-[#0b0b0c] shadow-2xl shadow-black/20">
              <div className="border-b border-white/10 bg-gradient-to-r from-white/[0.07] via-white/[0.03] to-transparent p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06]">
                      <Sparkles className="h-5 w-5 text-[#8abaff]" />
                    </div>
                    <div>
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <p className="text-xs uppercase tracking-[0.22em] text-[#8abaff]">Daily AI Briefing</p>
                        {dailyBriefing?.provider && (
                          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-gray-400">
                            {dailyBriefing.provider === 'gemini' ? 'Gemini' : 'Metrics fallback'}
                          </span>
                        )}
                      </div>
                      <h2 className="font-unbounded text-xl text-white">Today at The Record Base</h2>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarDays className="h-3.5 w-3.5" />
                          {dailyBriefing?.date_label || 'Loading today’s business day'}
                        </span>
                        {dailyBriefing?.timezone && <span>{dailyBriefing.timezone}</span>}
                        {dailyBriefing?.generated_at && (
                          <span>Updated {new Date(dailyBriefing.generated_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <Button
                    onClick={() => loadDailyBriefing(true)}
                    disabled={dailyBriefingLoading}
                    variant="outline"
                    className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]"
                  >
                    {dailyBriefingLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    {dailyBriefingLoading ? 'Updating' : 'Refresh briefing'}
                  </Button>
                </div>
              </div>

              {dailyBriefingLoading && !dailyBriefing ? (
                <div className="flex items-center gap-3 p-6 text-sm text-gray-400">
                  <Loader2 className="h-5 w-5 animate-spin text-[#8abaff]" />
                  Building today’s operational breakdown…
                </div>
              ) : dailyBriefingError && !dailyBriefing ? (
                <div className="m-5 flex items-start gap-3 rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  {dailyBriefingError}
                </div>
              ) : dailyBriefing ? (
                <div className="p-5 sm:p-6">
                  {dailyBriefingError && (
                    <div className="mb-4 rounded-lg border border-amber-400/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
                      {dailyBriefingError}
                    </div>
                  )}
                  <h3 className="max-w-4xl font-unbounded text-lg leading-relaxed text-white">{dailyBriefing.headline}</h3>
                  <p className="mt-2 max-w-5xl text-sm leading-6 text-gray-400">{dailyBriefing.summary}</p>

                  <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {dailyMetricCards.map((metric) => (
                      <div key={metric.label} className="rounded-xl border border-white/10 bg-white/[0.025] px-4 py-3">
                        <p className="text-[10px] uppercase tracking-[0.18em] text-gray-500">{metric.label}</p>
                        <p className="mt-1 font-unbounded text-xl text-white">{Number(metric.value).toLocaleString()}</p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-5 grid gap-4 lg:grid-cols-3">
                    {[
                      { title: 'Wins', items: dailyBriefing.wins, tone: 'border-emerald-400/15 bg-emerald-400/[0.04]', dot: 'bg-emerald-300' },
                      { title: 'Watchouts', items: dailyBriefing.watchouts, tone: 'border-amber-400/15 bg-amber-400/[0.04]', dot: 'bg-amber-300' },
                      { title: 'Next priorities', items: dailyBriefing.priorities, tone: 'border-[#66a8ff]/20 bg-[#66a8ff]/[0.04]', dot: 'bg-[#66a8ff]' },
                    ].map((section) => (
                      <div key={section.title} className={`rounded-xl border p-4 ${section.tone}`}>
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-300">{section.title}</p>
                        <ul className="mt-3 space-y-2.5">
                          {(Array.isArray(section.items) ? section.items : []).map((item, index) => (
                            <li key={`${section.title}-${index}`} className="flex items-start gap-2.5 text-sm leading-5 text-gray-300">
                              <span className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${section.dot}`} />
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>

                  {dailyBriefing.note && (
                    <p className="mt-4 text-xs text-gray-500">{dailyBriefing.note}</p>
                  )}
                </div>
              ) : null}
            </section>

            <div className="rounded-xl border border-white/10 bg-gradient-to-r from-surface via-surface/95 to-[#0f172a] p-5 mb-8">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">Chromaprint Sync</p>
                  <h2 className="font-unbounded text-xl text-white">Fetch approved and distributed fingerprints</h2>
                  <p className="text-sm text-gray-400 mt-1">
                    Backfill Chromaprint for approved or distributed releases with audio in smaller batches until the catalog is fully synced. Rejected releases are removed from the catalog.
                  </p>
                </div>
                <Button
                  onClick={handleFetchChromaprint}
                  disabled={chromaprintLoading}
                  className="bg-[#0070f3] text-white hover:bg-[#005fce] shadow-lg shadow-[#0070f3]/20"
                >
                  {chromaprintLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Fetching
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4" />
                      Fetch All Chromaprint
                    </>
                  )}
                </Button>
              </div>
              {chromaprintResult && (
                <div className="mt-4">
                  <p className="text-xs text-gray-500 mb-3">
                    Processed counts releases. Stored counts the Chromaprint catalog rows written for those releases.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-3 text-sm">
                    <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                      <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Processed</p>
                      <p className="text-white font-medium">{chromaprintResult.processed ?? 0}</p>
                    </div>
                    {typeof chromaprintResult.batches === 'number' && (
                      <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                        <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Batches</p>
                        <p className="text-white font-medium">{chromaprintResult.batches}</p>
                      </div>
                    )}
                    <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                      <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Stored</p>
                      <p className="text-white font-medium">{chromaprintResult.stored ?? 0}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                      <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Skipped</p>
                      <p className="text-white font-medium">{chromaprintResult.skipped ?? 0}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div id="royalty-streams" className="rounded-xl border border-white/10 bg-surface p-5 mb-8">
              <div className="flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between mb-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">Royalty Streams</p>
                  <h2 className="font-unbounded text-xl text-white">Import Spotify and Apple Music streams</h2>
                  <p className="text-sm text-gray-400">
                    Upload a CSV export from your distributor or royalty system. Monthly artist earning summaries with `Release Artist` and `Total` are also supported and update each artist's Bank balance.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button
                    onClick={downloadRoyaltyImportTemplate}
                    variant="outline"
                    className="border-white/10 text-white hover:bg-white/5"
                  >
                    <Download className="w-4 h-4" />
                    Download Royalty Template
                  </Button>
                  <Button
                    onClick={downloadSpotifyStreamTemplate}
                    variant="outline"
                    className="border-white/10 text-white hover:bg-white/5"
                  >
                    <Download className="w-4 h-4" />
                    Download Spotify Template
                  </Button>
                  <Button
                    onClick={() => handleLoadRoyaltySample(false)}
                    disabled={royaltyImportSampleLoading || royaltyImportLoading}
                    variant="outline"
                    className="border-white/10 text-white hover:bg-white/5"
                  >
                    {royaltyImportSampleLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
                    Use Test CSV
                  </Button>
                  <Button
                    onClick={() => handleLoadRoyaltySample(true)}
                    disabled={royaltyImportSampleLoading || royaltyImportLoading}
                    variant="outline"
                    className="border-white/10 text-white hover:bg-white/5"
                  >
                    {royaltyImportSampleLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    Download Test CSV
                  </Button>
                  <Button
                    onClick={handleRoyaltyUpload}
                    disabled={!royaltyImportFile || royaltyImportLoading || royaltyImportSampleLoading}
                    className="bg-[#0070f3] text-white hover:bg-[#005fce] shadow-lg shadow-[#0070f3]/20"
                  >
                    {royaltyImportLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Upload Report
                  </Button>
                </div>
              </div>

              {royaltyImportError && (
                <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                  {royaltyImportError}
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-2">
                <label className="rounded-lg border border-dashed border-white/15 bg-black/20 p-4 flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-[0.2em] text-gray-500">CSV File</span>
                  <Input
                    ref={royaltyFileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(event) => setRoyaltyImportFile(event.target.files?.[0] || null)}
                    className="bg-transparent border-white/10 text-white"
                  />
                  <span className="text-xs text-gray-500">
                    Use a CSV export with `song name`, `artist name`, `isrc`, and `streams` for usage, `period`, `description`, `isrc`, `upc`, and `net amount` for royalty statements, or `Release Artist` and `Total` for monthly artist earnings summaries.
                  </span>
                </label>
                <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Platform Notes</p>
                  <ul className="mt-3 space-y-2 text-sm text-gray-300">
                    <li>Spotify exports match by ISRC first, then by song name and artist name.</li>
                    <li>Apple Music royalty statements still match by description, ISRC, or UPC.</li>
                    <li>Stream rows update release totals even when net amount is missing.</li>
                    <li>Artist earning summaries use the dated filename as the month and replace that artist/month entry if uploaded again.</li>
                  </ul>
                </div>
              </div>

              {royaltyImportResult && (
                <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs uppercase tracking-[0.2em] text-emerald-200">
                      {getUsageSummaryLabel(royaltyImportResult.source_format)}
                    </span>
                    <p className="text-sm text-gray-300">
                      Usage summary rows update release totals even when the report does not include a money column.
                    </p>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-5 text-sm">
                    <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                      <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Rows</p>
                      <p className="text-white text-2xl font-unbounded leading-none">{royaltyImportResult.imported_rows ?? 0}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                      <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Matched</p>
                      <p className="text-white text-2xl font-unbounded leading-none">{royaltyImportResult.matched_rows ?? 0}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                      <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Total Streams</p>
                      <p className="text-white text-2xl font-unbounded leading-none">{Number(royaltyImportResult.total_streams || 0).toLocaleString()}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                      <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Users Updated</p>
                      <p className="text-white text-2xl font-unbounded leading-none">{royaltyImportResult.users_updated ?? 0}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                      <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">
                        {royaltyImportResult.source_format?.startsWith('usage_summary_') || royaltyImportResult.source_format === 'spotify_stream_export' ? 'Estimated Payment' : 'Total Amount'}
                      </p>
                      <p className="text-white text-2xl font-unbounded leading-none">
                        {(royaltyImportResult.source_format?.startsWith('usage_summary_') || royaltyImportResult.source_format === 'spotify_stream_export')
                          ? formatMoney(royaltyImportResult.estimated_payment ?? (Number(royaltyImportResult.total_streams || 0) * Number(royaltyImportResult.estimated_stream_rate || 0)))
                          : formatMoney(royaltyImportResult.total_amount)}
                      </p>
                      {(royaltyImportResult.source_format?.startsWith('usage_summary_') || royaltyImportResult.source_format === 'spotify_stream_export') && (
                        <p className="mt-2 text-xs text-gray-400">
                          Estimated at {formatStreamRate(royaltyImportResult.estimated_stream_rate || 0)} {getUsageSummaryRateLabel(royaltyImportResult.source_format)}.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {royaltyImportResult?.platform_breakdown && (
                <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Platform Breakdown</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {Object.entries(royaltyImportResult.platform_breakdown).map(([platform, platformData]) => (
                      <div key={platform} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-3">
                        <p className="text-sm font-medium text-white capitalize">{platform}</p>
                        <p className="text-xs text-gray-400 mt-1">{platformData.rows ?? 0} row{(platformData.rows ?? 0) === 1 ? '' : 's'}</p>
                        <p className="text-xs text-gray-400 mt-1">{Number(platformData.streams || 0).toLocaleString()} stream{Number(platformData.streams || 0) === 1 ? '' : 's'}</p>
                        <p className="text-sm text-emerald-300 mt-2">
                          {(royaltyImportResult.source_format?.startsWith('usage_summary_') || royaltyImportResult.source_format === 'spotify_stream_export')
                            ? formatMoney(platformData.estimated_payment ?? (Number(platformData.streams || 0) * Number(royaltyImportResult.estimated_stream_rate || 0)))
                            : formatMoney(platformData.amount)}
                        </p>
                        {(royaltyImportResult.source_format?.startsWith('usage_summary_') || royaltyImportResult.source_format === 'spotify_stream_export') && (
                          <p className="text-[11px] text-gray-500 mt-1">
                            Rate: {formatStreamRate((platformData.estimated_rate ?? royaltyImportResult.estimated_stream_rate) || 0)} {getUsageSummaryRateLabel(royaltyImportResult.source_format)}.
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {Array.isArray(royaltyImportResult?.estimated_artist_breakdown) && royaltyImportResult.estimated_artist_breakdown.length > 0 && (
                <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Estimated Earnings by Artist</p>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-gray-500 border-b border-white/10">
                          <th className="pb-3 font-medium">Artist</th>
                          <th className="pb-3 font-medium">Role</th>
                          <th className="pb-3 font-medium">Estimated Streams</th>
                          <th className="pb-3 font-medium">Estimated Earnings</th>
                        </tr>
                      </thead>
                      <tbody>
                        {royaltyImportResult.estimated_artist_breakdown.map((artist) => (
                          <tr key={artist.user_id} className="border-b border-white/5 last:border-b-0">
                            <td className="py-3 pr-4 text-white">{artist.name || artist.email || 'Unknown artist'}</td>
                            <td className="py-3 pr-4 text-gray-300 capitalize">{String(artist.role || '').replace('_', ' ')}</td>
                            <td className="py-3 pr-4 text-gray-300">{Number(artist.estimated_streams || 0).toLocaleString()}</td>
                            <td className="py-3 text-emerald-300 font-semibold">${Number(artist.estimated_income || 0).toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4 mb-8">
              {revenueCards.map((card) => {
                const Icon = card.icon;
                return (
                  <motion.div
                    key={card.label}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-xl border border-white/10 bg-surface p-5"
                  >
                    <div className="flex items-center justify-between mb-4">
                      <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center">
                        <Icon className={`w-5 h-5 ${card.tone}`} />
                      </div>
                    </div>
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">{card.label}</p>
                    <p className="font-unbounded text-2xl text-white">{card.value}</p>
                  </motion.div>
                );
              })}
            </div>

            <div className="mb-8 rounded-xl border border-amber-400/20 bg-gradient-to-r from-amber-500/10 via-white/5 to-transparent p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-amber-300 mb-2">Enterprise Access</p>
                  <h2 className="font-unbounded text-xl text-white">Grant private portal access from the admin area</h2>
                  <p className="text-sm text-gray-400 mt-1">
                    Manage enterprise portal access explicitly, separate from the billing plan, so Label accounts keep their normal plan access unless you also approve the private portal.
                  </p>
                </div>
                <Link
                  to="/admin/enterprise-access"
                  className="inline-flex items-center justify-center rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-black transition hover:bg-amber-300"
                >
                  Open Enterprise Access
                </Link>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-surface p-5 mb-8">
              <div className="flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between mb-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">Chromaprint Import</p>
                  <h2 className="font-unbounded text-xl text-white">Import songs from CSV + ZIP</h2>
                  <p className="text-sm text-gray-400">
                    Upload a CSV with title, artist, and audio filename columns, plus a ZIP of the audio files to fingerprint.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button
                    onClick={downloadChromaprintTemplate}
                    variant="outline"
                    className="border-white/10 text-white hover:bg-white/5"
                  >
                    <Download className="w-4 h-4" />
                    Download Template
                  </Button>
                  <Button
                    onClick={handlePreviewImport}
                    disabled={importPreviewLoading || importLoading}
                    variant="outline"
                    className="border-white/10 text-white hover:bg-white/5"
                  >
                    {importPreviewLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
                    Preview Import
                  </Button>
                  <Button
                    onClick={handleRunImport}
                    disabled={importLoading || importPreviewLoading}
                    className="bg-[#0070f3] text-white hover:bg-[#005fce] shadow-lg shadow-[#0070f3]/20"
                  >
                    {importLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Run Import
                  </Button>
                </div>
              </div>

              {importError && (
                <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                  {importError}
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-2">
                <label className="rounded-lg border border-dashed border-white/15 bg-black/20 p-4 flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-[0.2em] text-gray-500">CSV File</span>
                  <Input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(event) => setImportCsvFile(event.target.files?.[0] || null)}
                    className="bg-transparent border-white/10 text-white"
                  />
                  <span className="text-xs text-gray-500">Required columns: `title`, `artist`, `audio_filename`. Use the template for the full example.</span>
                </label>
                <label className="rounded-lg border border-dashed border-white/15 bg-black/20 p-4 flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-[0.2em] text-gray-500">Audio ZIP</span>
                  <Input
                    type="file"
                    accept=".zip,application/zip"
                    onChange={(event) => setImportArchiveFile(event.target.files?.[0] || null)}
                    className="bg-transparent border-white/10 text-white"
                  />
                  <span className="text-xs text-gray-500">Each row should reference a file name inside the ZIP.</span>
                </label>
              </div>

              {importPreview && (
                <div className="mt-4 grid gap-3 sm:grid-cols-4 text-sm">
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Rows</p>
                    <p className="text-white font-medium">{importPreview.rows ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Stored</p>
                    <p className="text-white font-medium">{importPreview.stored ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Skipped</p>
                    <p className="text-white font-medium">{importPreview.skipped ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Existing</p>
                    <p className="text-white font-medium">{importPreview.skipped_existing ?? 0}</p>
                  </div>
                </div>
              )}

              {Array.isArray(importPreview?.items) && importPreview.items.length > 0 && (
                <div className="mt-4 space-y-2 max-h-72 overflow-auto pr-1">
                  {importPreview.items.map((item) => (
                    <div key={`${item.row}-${item.title}`} className="rounded-lg border border-white/10 bg-black/20 px-4 py-3 text-sm">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="text-white font-medium">{item.title}</p>
                          <p className="text-gray-400">{item.artist_text}</p>
                        </div>
                        <div className="text-right">
                          <p className="capitalize text-gray-300">{item.status}</p>
                          <p className="text-gray-500">{item.reason}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-white/10 bg-surface p-5 mb-8">
              <div className="flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between mb-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">ISRC Catalog Sync</p>
                  <h2 className="font-unbounded text-xl text-white">Wire distributor ISRCs onto the catalog</h2>
                  <p className="text-sm text-gray-400">
                    Upload a catalog overview CSV like the Delivery API export to match by release ID, catalog number, track ID, UPC, and title so ISRCs land on the right tracks.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button
                    onClick={downloadIsrcCatalogTemplate}
                    variant="outline"
                    className="border-white/10 text-white hover:bg-white/5"
                  >
                    <Download className="w-4 h-4" />
                    Download ISRC Template
                  </Button>
                  <Button
                    onClick={() => runIsrcCatalogImport(false)}
                    disabled={isrcImportPreviewLoading || isrcImportLoading}
                    variant="outline"
                    className="border-white/10 text-white hover:bg-white/5"
                  >
                    {isrcImportPreviewLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
                    Preview ISRC Sync
                  </Button>
                  <Button
                    onClick={() => runIsrcCatalogImport(true)}
                    disabled={isrcImportLoading || isrcImportPreviewLoading}
                    className="bg-[#0070f3] text-white hover:bg-[#005fce] shadow-lg shadow-[#0070f3]/20"
                  >
                    {isrcImportLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Apply ISRC Sync
                  </Button>
                </div>
              </div>

              {isrcImportError && (
                <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                  {isrcImportError}
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
                <label className="rounded-lg border border-dashed border-white/15 bg-black/20 p-4 flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-[0.2em] text-gray-500">Catalog CSV</span>
                  <Input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(event) => setIsrcImportFile(event.target.files?.[0] || null)}
                    className="bg-transparent border-white/10 text-white"
                  />
                  <span className="text-xs text-gray-500">
                    Best results come from files with `Release ID`, `Catalog Number`, `Track ID`, `Track Listing`, `UPC`, `Track Title`, and `ISRC`.
                  </span>
                </label>
                <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Matching Rules</p>
                  <ul className="mt-3 space-y-2 text-sm text-gray-300">
                    <li>Release ID first, then catalog number and release link</li>
                    <li>Track ID and track listing before title-based track matching</li>
                    <li>`Not Assigned` values stay blank and will not overwrite real ISRCs</li>
                    <li>Only UPC, release ISRC, and track ISRC fields are touched</li>
                  </ul>
                </div>
              </div>

              {isrcImportPreview && (
                <div className="mt-4 grid gap-3 sm:grid-cols-6 text-sm">
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Rows</p>
                    <p className="text-white font-medium">{isrcImportPreview.rows_processed ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Matched</p>
                    <p className="text-white font-medium">{isrcImportPreview.rows_matched ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Updated</p>
                    <p className="text-white font-medium">{isrcImportPreview.releases_updated ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">UPC Updates</p>
                    <p className="text-white font-medium">{isrcImportPreview.upc_updates ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">ISRC Updates</p>
                    <p className="text-white font-medium">{isrcImportPreview.isrc_updates ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Track Updates</p>
                    <p className="text-white font-medium">{isrcImportPreview.track_updates ?? 0}</p>
                  </div>
                </div>
              )}

              {Array.isArray(isrcImportPreview?.updated_releases) && isrcImportPreview.updated_releases.length > 0 && (
                <div className="mt-4 space-y-2 max-h-72 overflow-auto pr-1">
                  {isrcImportPreview.updated_releases.map((item) => (
                    <div key={`${item.release_id}-${item.title}`} className="rounded-lg border border-white/10 bg-black/20 px-4 py-3 text-sm">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="text-white font-medium">{item.title || 'Untitled release'}</p>
                          <p className="text-gray-400">{item.release_id}</p>
                        </div>
                        <div className="text-right">
                          <p className="capitalize text-gray-300">{item.match_source || 'unknown'}</p>
                          <p className="text-gray-500">{(item.updated_fields || []).join(', ') || 'No changes'}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {Array.isArray(isrcImportPreview?.skipped_rows) && isrcImportPreview.skipped_rows.length > 0 && (
                <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Skipped Rows</p>
                  <div className="mt-3 space-y-2 max-h-48 overflow-auto pr-1 text-sm">
                    {isrcImportPreview.skipped_rows.map((item) => (
                      <div key={`skip-${item.row_number}-${item.reason}`} className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-surface-elevated px-3 py-2">
                        <p className="text-white">Row {item.row_number}</p>
                        <p className="text-gray-400">{item.reason}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-white/10 bg-surface p-5 mb-8">
              <div className="flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between mb-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">Metadata Sync</p>
                  <h2 className="font-unbounded text-xl text-white">Sync song metadata from CSV</h2>
                  <p className="text-sm text-gray-400">
                    Upload a CSV export from Numbers or Excel to match release titles, artist names, and ISRCs back onto catalog rows.
                    This tool accepts Spotify, Deezer, Meta, TikTok, Apple, and Shazam usage summaries plus the regular royalty statement format.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button
                    onClick={downloadSongMetadataTemplate}
                    variant="outline"
                    className="border-white/10 text-white hover:bg-white/5"
                  >
                    <Download className="w-4 h-4" />
                    Download Template
                  </Button>
                  <Button
                    onClick={() => runSongMetadataImport(false)}
                    disabled={metadataImportPreviewLoading || metadataImportLoading}
                    variant="outline"
                    className="border-white/10 text-white hover:bg-white/5"
                  >
                    {metadataImportPreviewLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
                    Preview Match
                  </Button>
                  <Button
                    onClick={() => runSongMetadataImport(true)}
                    disabled={metadataImportLoading || metadataImportPreviewLoading}
                    className="bg-[#0070f3] text-white hover:bg-[#005fce] shadow-lg shadow-[#0070f3]/20"
                  >
                    {metadataImportLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Apply Updates
                  </Button>
                </div>
              </div>

              {metadataImportError && (
                <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                  {metadataImportError}
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
                <label className="rounded-lg border border-dashed border-white/15 bg-black/20 p-4 flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-[0.2em] text-gray-500">CSV File</span>
                  <Input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(event) => setMetadataImportFile(event.target.files?.[0] || null)}
                    className="bg-transparent border-white/10 text-white"
                  />
                  <span className="text-xs text-gray-500">
                    Use a CSV export with song or release title, artist name, ISRC, and the platform count column. Spotify, Deezer, and Apple use Streams; Meta and Shazam use Usage Total; TikTok uses Creations.
                  </span>
                </label>
                <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Matching Rules</p>
                  <ul className="mt-3 space-y-2 text-sm text-gray-300">
                    <li>Release ID or UPC</li>
                    <li>Exact title + artist + date</li>
                    <li>Loose title + artist</li>
                    <li>Platform usage summaries match by ISRC first, then by song title and artist name</li>
                  </ul>
                </div>
              </div>

              {metadataImportPreview && (
                <div className="mt-4 grid gap-3 sm:grid-cols-5 text-sm">
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Rows</p>
                    <p className="text-white font-medium">{metadataImportPreview.rows_processed ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Matched</p>
                    <p className="text-white font-medium">{metadataImportPreview.rows_matched ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Unmatched</p>
                    <p className="text-white font-medium">{metadataImportPreview.rows_unmatched ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Updated</p>
                    <p className="text-white font-medium">{metadataImportPreview.releases_updated ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 px-4 py-3">
                    <p className="text-gray-500 uppercase tracking-[0.2em] text-[10px] mb-1">Matched Releases</p>
                    <p className="text-white font-medium">{metadataImportPreview.releases_matched ?? 0}</p>
                  </div>
                </div>
              )}

              {Array.isArray(metadataImportPreview?.updated_releases) && metadataImportPreview.updated_releases.length > 0 && (
                <div className="mt-4 space-y-2 max-h-72 overflow-auto pr-1">
                  {metadataImportPreview.updated_releases.map((item) => (
                    <div key={`${item.release_id}-${item.title}`} className="rounded-lg border border-white/10 bg-black/20 px-4 py-3 text-sm">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="text-white font-medium">{item.title || 'Untitled release'}</p>
                          <p className="text-gray-400">{(item.primary_artists || []).join(', ') || 'Unknown artist'}</p>
                        </div>
                        <div className="text-right">
                          <p className="capitalize text-gray-300">{item.match_source || 'unknown'}</p>
                          <p className="text-gray-500">{(item.updated_fields || []).join(', ') || 'No changes'}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-white/10 bg-surface p-5 mb-8">
              <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between mb-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#66a8ff] mb-2">Chromaprint Catalog</p>
                  <h2 className="font-unbounded text-xl text-white">Approved and distributed songs and albums</h2>
                  <p className="text-sm text-gray-400">
                    These are the approved and distributed release tracks and album summaries currently stored in Chromaprint.
                  </p>
                </div>
                <p className="text-sm text-gray-300">
                  {chromaprintCatalog.length} item{chromaprintCatalog.length === 1 ? '' : 's'}
                </p>
              </div>

              {chromaprintCatalogLoading ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="w-6 h-6 text-[#0070f3] animate-spin" />
                </div>
              ) : chromaprintCatalog.length === 0 ? (
                <p className="text-sm text-gray-400">No Chromaprint songs have been indexed yet.</p>
              ) : (
                <div className="grid gap-3">
                  {chromaprintCatalog.map((item) => (
                    <div
                      key={item.id || `${item.release_id}-${item.track_number}-${item.track_title}`}
                      className="rounded-lg border border-white/10 bg-black/20 px-4 py-3"
                    >
                      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                        <div>
                          <p className="text-white font-medium flex items-center gap-2">
                            <Disc3 className="w-4 h-4 text-[#66a8ff]" />
                            {item.track_title || `Track ${item.track_number || 1}`}
                            {item.entry_type === 'album' && (
                              <span className="rounded-full border border-[#0070f3]/20 bg-[#0070f3]/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.18em] text-[#9cc7ff]">
                                Album
                              </span>
                            )}
                          </p>
                          <p className="text-sm text-gray-400">
                            {item.artist_text || 'Unknown artist'} • {item.release_title || 'Unknown release'}
                            {item.entry_type === 'album' && item.track_count ? ` • ${item.track_count} tracks` : ''}
                          </p>
                        </div>
                        <div className="text-xs text-gray-500 lg:text-right">
                          <p>{item.entry_type === 'album' ? 'Album summary' : `Track ${item.track_number || '—'}`}</p>
                          <p className="capitalize">{item.status || 'unknown'}</p>
                          <p>{item.approved_at ? new Date(item.approved_at).toLocaleString() : 'Approved track'}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-xl border border-white/10 bg-surface p-5 lg:col-span-2">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="font-unbounded text-xl text-white">Tech Health</h2>
                    <p className="text-sm text-gray-400">Current platform status and operational note.</p>
                  </div>
                  <span className="px-3 py-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-200 text-xs">
                    {data?.tech_health?.status || 'operational'}
                  </span>
                </div>
                <p className="text-gray-300">{data?.tech_health?.note || 'Core API reachable'}</p>

                <div className="grid sm:grid-cols-2 gap-4 mt-6">
                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Seat</p>
                    <p className="text-white font-medium">{data?.seat?.seat_title || 'Overview Seat'}</p>
                    <p className="text-gray-400 text-sm">Level {data?.seat?.power_level ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Department</p>
                    <p className="text-white font-medium">{data?.seat?.seat_department || 'Overview'}</p>
                    <p className="text-gray-400 text-sm">{data?.seat?.seat_status || 'active'}</p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-surface p-5">
                <h2 className="font-unbounded text-xl text-white mb-4">Recent Audit Trail</h2>
                <div className="space-y-3 max-h-[480px] overflow-auto pr-1">
                  {(data?.audit_log || []).length === 0 ? (
                    <p className="text-sm text-gray-400">No audit records yet.</p>
                  ) : (
                    data.audit_log.map((entry) => (
                      <div key={entry.id || `${entry.occurred_at}-${entry.subject}`} className="rounded-lg border border-white/10 bg-surface-elevated p-3">
                        <p className="text-xs text-gray-500 mb-1">{entry.log_line?.split(' | ')[0] || entry.occurred_at}</p>
                        <p className="text-sm text-white font-medium">{entry.subject}</p>
                        <p className="text-xs text-gray-400 mt-1">{entry.log_line}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
