import { useState, useEffect } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { 
  Download, FileSpreadsheet, Loader2, CheckCircle2, AlertCircle
} from 'lucide-react';
import { motion } from 'framer-motion';

export default function AdminExport() {
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [pendingCount, setPendingCount] = useState(null);

  const loadPendingCount = async () => {
    try {
      const { data } = await adminAPI.exportPendingCount();
      setPendingCount(data.pending_count);
    } catch (err) {
      console.error('Failed to load pending count:', err);
    }
  };

  useEffect(() => {
    loadPendingCount();
  }, []);

  const handleExport = async () => {
    setLoading(true);
    setSuccess(false);
    
    try {
      const response = await adminAPI.exportCSV();
      
      const blob = new Blob([response.data], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `too_lost_export_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      
      setSuccess(true);
      loadPendingCount();
      setTimeout(() => setSuccess(false), 3000);
    } catch (err) {
      console.error('Failed to export:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/20 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-export-title">
                Too Lost Export
              </h1>
              <p className="text-gray-400 text-sm">
                Generate CSV for bulk release distribution
              </p>
            </div>
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-2xl"
        >
          {/* Pending Counter */}
          {pendingCount !== null && (
            <div className={`p-4 rounded-lg border mb-6 flex items-center justify-between ${
              pendingCount > 0 
                ? 'bg-[#0070f3]/10 border-[#0070f3]/30' 
                : 'bg-surface border-white/10'
            }`} data-testid="pending-export-counter">
              <div className="flex items-center gap-3">
                {pendingCount > 0 ? (
                  <AlertCircle className="w-5 h-5 text-[#0070f3]" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                )}
                <div>
                  <p className="text-white font-semibold">
                    {pendingCount > 0 ? `${pendingCount} release${pendingCount !== 1 ? 's' : ''} pending export` : 'All caught up'}
                  </p>
                  <p className="text-sm text-gray-400">
                    {pendingCount > 0 ? 'Approved releases waiting to be shipped to Too Lost' : 'No new releases to export'}
                  </p>
                </div>
              </div>
              {pendingCount > 0 && (
                <span className="text-2xl font-unbounded font-bold text-[#0070f3]">{pendingCount}</span>
              )}
            </div>
          )}

          {/* Export Card */}
          <div className="p-8 rounded-lg bg-surface border border-white/10">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-16 h-16 rounded-xl bg-emerald-500/20 flex items-center justify-center">
                <FileSpreadsheet className="w-8 h-8 text-emerald-400" />
              </div>
              <div>
                <h2 className="font-unbounded font-semibold text-white text-xl">
                  Bulk CSV Generator
                </h2>
                <p className="text-gray-400">
                  Export approved, un-exported releases
                </p>
              </div>
            </div>

            <div className="space-y-4 mb-8">
              <h3 className="font-medium text-white">Included Fields:</h3>
              <div className="grid grid-cols-2 gap-2 text-sm text-gray-400">
                <span>Title</span>
                <span>Primary Artists</span>
                <span>Featured Artists</span>
                <span>Genre / Language</span>
                <span>Release Date</span>
                <span>UPC / ISRC</span>
                <span>Label Name</span>
                <span>P-Line / C-Line</span>
                <span>Spotify URI / Apple ID</span>
                <span>Explicit (YES/NO)</span>
                <span>New Artist Flag</span>
                <span>Per-Artist Socials</span>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-surface-elevated border border-white/5 mb-6">
              <h4 className="font-medium text-white mb-2">Branding Injection</h4>
              <ul className="space-y-1 text-sm text-[#0070f3]">
                <li>label_name = User's Custom Label</li>
                <li>p_line = "℗ 2026 [Label Name]"</li>
                <li>c_line = "© 2026 [Label Name]"</li>
              </ul>
            </div>

            <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30 mb-6">
              <h4 className="font-medium text-amber-400 mb-1">Duplicate Protection</h4>
              <p className="text-sm text-gray-400">
                Each export only includes releases that haven't been exported before. Once downloaded, releases are stamped as exported with a timestamp.
              </p>
            </div>

            {success && (
              <div className="p-3 rounded bg-emerald-500/10 border border-emerald-500/50 text-emerald-400 text-sm mb-6 flex items-center gap-2" data-testid="export-success">
                <CheckCircle2 className="w-4 h-4" />
                CSV exported successfully! Releases have been stamped as exported.
              </div>
            )}

            <Button
              onClick={handleExport}
              disabled={loading || pendingCount === 0}
              size="lg"
              className="w-full bg-emerald-500 hover:bg-emerald-600 text-white disabled:opacity-50"
              data-testid="export-csv-btn"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                  Generating CSV...
                </>
              ) : pendingCount === 0 ? (
                'No Releases to Export'
              ) : (
                <>
                  <Download className="w-5 h-5 mr-2" />
                  Export {pendingCount || ''} Release{pendingCount !== 1 ? 's' : ''}
                </>
              )}
            </Button>
          </div>
        </motion.div>
      </div>
    </Layout>
  );
}
