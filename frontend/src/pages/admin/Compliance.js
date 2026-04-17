import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Eye, FileText, Loader2, Shield, Users2 } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';

export default function AdminCompliance() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewType, setPreviewType] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [verifyingId, setVerifyingId] = useState(null);
  const [error, setError] = useState('');
  const previewObjectUrlRef = useRef('');

  useEffect(() => {
    loadQueue();
    return () => {
      if (previewObjectUrlRef.current) {
        URL.revokeObjectURL(previewObjectUrlRef.current);
      }
    };
  }, []);

  const loadQueue = async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getComplianceQueue();
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load compliance queue.');
    } finally {
      setLoading(false);
    }
  };

  const handleView = async (item) => {
    if (!item?.id) return;
    setSelectedItem(item);
    setPreviewLoading(true);
    setError('');
    try {
      if (previewObjectUrlRef.current) {
        URL.revokeObjectURL(previewObjectUrlRef.current);
        previewObjectUrlRef.current = '';
      }
      const { data, headers } = await adminAPI.getComplianceDocument(item.id);
      const objectUrl = URL.createObjectURL(data);
      previewObjectUrlRef.current = objectUrl;
      setPreviewUrl(objectUrl);
      setPreviewType((headers['content-type'] || '').toLowerCase());
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load compliance document.');
      setPreviewUrl('');
      setPreviewType('');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleVerify = async (item) => {
    if (!item?.id) return;
    setVerifyingId(item.id);
    setError('');
    try {
      await adminAPI.verifyCompliance(item.id);
      await loadQueue();
      setSelectedItem((current) => (current?.id === item.id ? { ...current, compliance_status: 'VERIFIED' } : current));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to verify compliance status.');
    } finally {
      setVerifyingId(null);
    }
  };

  const statusCounts = items.reduce((acc, item) => {
    const status = (item.compliance_status || 'PENDING').toUpperCase();
    acc[status] = (acc[status] || 0) + 1;
    return acc;
  }, {});
  const visibleItems = items.filter((item) => (item.compliance_status || '').toUpperCase() !== 'VERIFIED');
  const visibleFilteredItems = visibleItems.filter((item) => {
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return [item.name, item.email, item.role, item.plan, item.compliance_status]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query));
  });

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <div className="flex-1">
            <div className="mb-8">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-emerald-500/15 flex items-center justify-center">
                  <Shield className="w-5 h-5 text-emerald-300" />
                </div>
                <div>
                  <h1 className="font-unbounded text-2xl font-bold text-white">Tax Compliance</h1>
                  <p className="text-gray-400 text-sm">Review uploaded tax documents and verify accounts for payouts.</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
              <div className="rounded-xl border border-white/10 bg-surface p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">Uploaded</p>
                <p className="font-unbounded text-2xl text-white">{items.length}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-surface p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">Pending</p>
                <p className="font-unbounded text-2xl text-amber-300">{statusCounts.PENDING || 0}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-surface p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">Verified</p>
                <p className="font-unbounded text-2xl text-emerald-300">{statusCounts.VERIFIED || 0}</p>
              </div>
            </div>

            <div className="relative mb-6">
              <Users2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, email, plan, or status..."
                className="pl-10 bg-surface border-white/10 text-white"
              />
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
              <div className="space-y-4">
                {visibleFilteredItems.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-surface p-8 text-center text-gray-400">
                    No pending tax documents found. Verified items are kept in the Owner Area.
                  </div>
                ) : (
                  visibleFilteredItems.map((item) => {
                    const verified = (item.compliance_status || '').toUpperCase() === 'VERIFIED';
                    return (
                      <motion.div
                        key={item.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="rounded-xl border border-white/10 bg-surface p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
                      >
                        <div>
                          <div className="flex items-center gap-3">
                            <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${verified ? 'bg-emerald-500/15' : 'bg-amber-500/15'}`}>
                              <FileText className={`w-4 h-4 ${verified ? 'text-emerald-300' : 'text-amber-300'}`} />
                            </div>
                            <div>
                              <p className="text-white font-medium">{item.name || 'Unnamed user'}</p>
                              <p className="text-sm text-gray-400">{item.email || 'No email'} • {item.plan || 'artist'} • {item.role || 'artist'}</p>
                            </div>
                          </div>
                          <div className="mt-3 flex items-center gap-2 text-xs">
                            <span className={`px-2.5 py-1 rounded-full border ${verified ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'}`}>
                              {(item.compliance_status || 'PENDING').toUpperCase()}
                            </span>
                            <span className="text-gray-500">
                              {item.compliance_uploaded_at ? `Uploaded ${new Date(item.compliance_uploaded_at).toLocaleString()}` : 'No upload timestamp'}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-3">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleView(item)}
                            className="border-white/10 bg-surface-elevated text-white hover:bg-white/5"
                          >
                            <Eye className="w-4 h-4 mr-2" />
                            View File
                          </Button>
                          <Button
                            type="button"
                            onClick={() => handleVerify(item)}
                            disabled={verifyingId === item.id || verified}
                            className="bg-emerald-500 hover:bg-emerald-600 text-white"
                          >
                            {verifyingId === item.id ? (
                              <>
                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                Verifying...
                              </>
                            ) : verified ? (
                              <>
                                <CheckCircle2 className="w-4 h-4 mr-2" />
                                Verified
                              </>
                            ) : (
                              <>
                                <Shield className="w-4 h-4 mr-2" />
                                Mark Verified
                              </>
                            )}
                          </Button>
                        </div>
                      </motion.div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <div className="w-full lg:w-[440px]">
            <div className="sticky top-24 rounded-2xl border border-white/10 bg-surface p-5">
              <div className="flex items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="font-unbounded text-lg text-white">Document Preview</h2>
                  <p className="text-sm text-gray-400">Select a user to load their uploaded file.</p>
                </div>
                {previewLoading && <Loader2 className="w-5 h-5 text-[#0070f3] animate-spin" />}
              </div>

              {selectedItem ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-white/10 bg-surface-elevated p-4">
                    <p className="text-white font-medium">{selectedItem.name || 'Unnamed user'}</p>
                    <p className="text-sm text-gray-400">{selectedItem.email || 'No email'}</p>
                    <p className="mt-2 text-xs text-gray-500">
                      Current status: <span className="text-white">{selectedItem.compliance_status || 'PENDING'}</span>
                    </p>
                  </div>

                  {previewUrl ? (
                    previewType.includes('pdf') ? (
                      <iframe
                        title="Compliance preview"
                        src={previewUrl}
                        className="h-[520px] w-full rounded-xl border border-white/10 bg-black"
                      />
                    ) : previewType.startsWith('image/') ? (
                      <img
                        src={previewUrl}
                        alt="Compliance preview"
                        className="max-h-[520px] w-full rounded-xl border border-white/10 object-contain bg-black"
                      />
                    ) : (
                      <div className="rounded-xl border border-white/10 bg-surface-elevated p-6 text-sm text-gray-300">
                        File preview is not available for this format.
                      </div>
                    )
                  ) : (
                    <div className="rounded-xl border border-dashed border-white/10 bg-surface-elevated p-8 text-center text-gray-400">
                      No document loaded.
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-white/10 bg-surface-elevated p-8 text-center text-gray-400">
                  Pick an uploaded file to preview and verify it here.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
