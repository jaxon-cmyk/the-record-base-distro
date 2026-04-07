import { useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { 
  Download, FileSpreadsheet, Loader2, CheckCircle2
} from 'lucide-react';
import { motion } from 'framer-motion';

export default function AdminExport() {
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleExport = async () => {
    setLoading(true);
    setSuccess(false);
    
    try {
      const response = await adminAPI.exportCSV();
      
      // Create download link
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
                  Export all approved releases for distribution
                </p>
              </div>
            </div>

            <div className="space-y-4 mb-8">
              <h3 className="font-medium text-white">Included Fields:</h3>
              <div className="grid grid-cols-2 gap-2 text-sm text-gray-400">
                <span>• Title</span>
                <span>• Primary Artists</span>
                <span>• Featured Artists</span>
                <span>• Genre</span>
                <span>• Language</span>
                <span>• Release Date</span>
                <span>• UPC</span>
                <span>• ISRC</span>
                <span>• Label Name</span>
                <span>• P-Line</span>
                <span>• C-Line</span>
                <span>• Spotify URI</span>
                <span>• Apple Music ID</span>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-surface-elevated border border-white/5 mb-6">
              <h4 className="font-medium text-white mb-2">Branding Injection</h4>
              <p className="text-sm text-gray-400">
                All exports include proper branding with custom label names:
              </p>
              <ul className="mt-2 space-y-1 text-sm text-[#0070f3]">
                <li>• label_name = User's Custom Label</li>
                <li>• p_line = "℗ 2026 [Label Name]"</li>
                <li>• c_line = "© 2026 [Label Name]"</li>
              </ul>
              <p className="mt-3 text-xs text-gray-500">
                YouTube will show: "Provided to YouTube by [User Label]"
              </p>
            </div>

            {success && (
              <div className="p-3 rounded bg-emerald-500/10 border border-emerald-500/50 text-emerald-400 text-sm mb-6 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                CSV exported successfully!
              </div>
            )}

            <Button
              onClick={handleExport}
              disabled={loading}
              size="lg"
              className="w-full bg-emerald-500 hover:bg-emerald-600 text-white"
              data-testid="export-csv-btn"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                  Generating CSV...
                </>
              ) : (
                <>
                  <Download className="w-5 h-5 mr-2" />
                  Export Approved Releases
                </>
              )}
            </Button>
          </div>

          {/* Info */}
          <div className="mt-6 p-4 rounded-lg bg-[#0070f3]/10 border border-[#0070f3]/30">
            <p className="text-sm text-[#0070f3]">
              <strong>Note:</strong> Only releases with "Approved" status are included in the export.
              Make sure to review and approve releases in the Queue before exporting.
            </p>
          </div>
        </motion.div>
      </div>
    </Layout>
  );
}
