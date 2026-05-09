import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Loader2, RefreshCw, Search } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';

function formatDate(value) {
  if (!value) return 'N/A';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'N/A' : date.toLocaleString();
}

function statusClass(status) {
  const normalized = String(status || '').toLowerCase();
  if (['flagged', 'failed', 'matched', 'unavailable', 'store_rejected'].includes(normalized)) {
    return 'border-red-400/30 bg-red-500/10 text-red-200';
  }
  if (['clearing', 'pending', 'open', 'waiting_on_admin'].includes(normalized)) {
    return 'border-amber-400/30 bg-amber-500/10 text-amber-200';
  }
  return 'border-white/10 bg-white/5 text-gray-300';
}

export default function AdminNeedsAttention() {
  const [sections, setSections] = useState([]);
  const [total, setTotal] = useState(0);
  const [generatedAt, setGeneratedAt] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await adminAPI.getNeedsAttention();
      setSections(Array.isArray(data?.sections) ? data.sections : []);
      setTotal(Number(data?.total || 0));
      setGeneratedAt(data?.generated_at || '');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load needs-attention items.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filteredSections = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return sections;
    return sections.map((section) => ({
      ...section,
      items: (section.items || []).filter((item) => [
        item.title,
        item.subtitle,
        item.reason,
        item.status,
        item.type,
      ].filter(Boolean).join(' ').toLowerCase().includes(query)),
    }));
  }, [sections, search]);

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-amber-300">Operations</p>
            <h1 className="mt-2 font-unbounded text-2xl font-bold text-white">Needs Attention</h1>
            <p className="mt-2 max-w-3xl text-sm text-gray-400">
              One place for releases, Content ID, ACRCloud, and support items that need a human pass.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search attention items..."
                className="bg-surface border-white/10 pl-10 text-white"
              />
            </div>
            <Button onClick={load} disabled={loading} variant="outline" className="border-white/10 text-white hover:bg-white/5">
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              Refresh
            </Button>
          </div>
        </div>

        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-amber-400/20 bg-amber-500/10 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-amber-200">Open Items</p>
            <p className="mt-2 font-unbounded text-3xl text-white">{total}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-surface p-4 sm:col-span-2">
            <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Last Refreshed</p>
            <p className="mt-2 text-sm text-gray-300">{formatDate(generatedAt)}</p>
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-[#66a8ff]" />
          </div>
        ) : total === 0 ? (
          <div className="rounded-xl border border-white/10 bg-surface p-10 text-center">
            <AlertTriangle className="mx-auto h-10 w-10 text-emerald-300" />
            <h2 className="mt-4 font-unbounded text-xl text-white">Nothing needs attention</h2>
            <p className="mt-2 text-sm text-gray-400">No flagged releases, Content ID blockers, ACRCloud issues, or open support items showed up.</p>
          </div>
        ) : (
          <div className="space-y-6">
            {filteredSections.map((section) => (
              <section key={section.key} className="rounded-xl border border-white/10 bg-surface p-5">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500">{section.label}</p>
                    <h2 className="mt-1 font-unbounded text-lg text-white">{(section.items || []).length} item{(section.items || []).length === 1 ? '' : 's'}</h2>
                  </div>
                </div>
                {(section.items || []).length === 0 ? (
                  <p className="rounded-lg border border-white/5 bg-black/20 p-4 text-sm text-gray-400">No matching items.</p>
                ) : (
                  <div className="grid gap-3 lg:grid-cols-2">
                    {section.items.map((item) => (
                      <Link key={`${section.key}-${item.id}`} to={item.href || '/admin/staff-menu'} className="group rounded-lg border border-white/10 bg-black/20 p-4 transition hover:border-white/20 hover:bg-white/[0.04]">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-white">{item.title}</p>
                            {item.subtitle && <p className="mt-1 truncate text-sm text-gray-400">{item.subtitle}</p>}
                          </div>
                          <ArrowRight className="h-4 w-4 shrink-0 text-gray-500 transition group-hover:translate-x-1 group-hover:text-white" />
                        </div>
                        <p className="mt-3 text-sm text-gray-300">{item.reason}</p>
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                          <span className={`rounded-full border px-3 py-1 text-xs ${statusClass(item.status)}`}>
                            {item.status || 'Needs review'}
                          </span>
                          <span className="text-xs text-gray-500">{formatDate(item.updated_at)}</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
