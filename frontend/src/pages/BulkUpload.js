import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { releasesAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { UploadCloud, FileSpreadsheet, Loader2, CheckCircle2, AlertTriangle, Link2 } from 'lucide-react';

const templateHeaders = ['title', 'primary_artist', 'genre', 'language', 'release_date', 'release_time', 'internal_notes'];

function parseCsv(text) {
  const [headerLine, ...lines] = text.split(/\r?\n/).filter(Boolean);
  if (!headerLine) return [];
  const headers = headerLine.split(',').map((item) => item.trim().toLowerCase());
  return lines.map((line) => {
    const values = line.split(',').map((item) => item.trim());
    return headers.reduce((acc, header, index) => {
      acc[header] = values[index] || '';
      return acc;
    }, {});
  });
}

function downloadTemplate() {
  const sampleRows = [
    templateHeaders.join(','),
    'Midnight Test,Jaxon West,Hip-Hop/Rap,English,2026-05-15,00:00,Priority summer single',
    'Late Night Radio,Holy House Records,R&B/Soul,English,2026-05-22,00:00,Needs clean metadata pass',
  ].join('\n');
  const blob = new Blob([sampleRows], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'trb-bulk-upload-template.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function BulkUpload() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [importing, setImporting] = useState(false);
  const [results, setResults] = useState({ created: 0, failed: [] });
  const [artistLibrary, setArtistLibrary] = useState([]);
  const [existingReleases, setExistingReleases] = useState([]);

  useEffect(() => {
    const loadContext = async () => {
      try {
        const [{ data: libraryData }, { data: releaseData }] = await Promise.all([
          releasesAPI.getArtistLibrary(),
          releasesAPI.getAll(undefined, true),
        ]);
        setArtistLibrary(Array.isArray(libraryData) ? libraryData : []);
        setExistingReleases(Array.isArray(releaseData) ? releaseData : []);
      } catch (err) {
        console.error('Failed to load bulk upload context:', err);
      }
    };

    loadContext();
  }, []);

  const rowAnalysis = useMemo(() => rows.map((row, index) => {
    const issues = [];
    if (!row.title) issues.push('Missing title');
    if (!row.primary_artist) issues.push('Missing primary artist');
    if (!row.genre) issues.push('Missing genre');
    if (!row.language) issues.push('Missing language');
    if (!row.release_date) issues.push('Missing release date');

    const duplicateInCsv = rows.findIndex((candidate, candidateIndex) => (
      candidateIndex !== index
      && candidate.title === row.title
      && candidate.primary_artist === row.primary_artist
      && candidate.release_date === row.release_date
    ));
    if (duplicateInCsv >= 0) issues.push('Duplicate row in CSV');

    const existingMatch = existingReleases.find((release) => (
      (release.title || '').trim().toLowerCase() === (row.title || '').trim().toLowerCase()
      && (release.release_date || '') === (row.release_date || '')
      && (release.primary_artists || []).some((artist) => artist.trim().toLowerCase() === (row.primary_artist || '').trim().toLowerCase())
    ));
    if (existingMatch) issues.push('Looks like an existing release already matches this row');

    const libraryMatch = artistLibrary.find((artist) => (artist.name || '').trim().toLowerCase() === (row.primary_artist || '').trim().toLowerCase()) || null;

    return {
      row,
      issues,
      isValid: issues.length === 0,
      libraryMatch,
      existingMatch,
    };
  }), [rows, artistLibrary, existingReleases]);

  const validRows = useMemo(
    () => rowAnalysis.filter((item) => item.isValid),
    [rowAnalysis],
  );

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRows(parseCsv(text));
    setResults({ created: 0, failed: [] });
  };

  const runImport = async () => {
    setImporting(true);
    const failures = [];
    let created = 0;

    for (const [index, item] of validRows.entries()) {
      const row = item.row;
      try {
        await releasesAPI.create({
          title: row.title,
          genre: row.genre,
          language: row.language,
          release_date: row.release_date,
          release_time: row.release_time || '00:00',
          primary_artists: [{
            name: row.primary_artist,
            isNewArtist: !item.libraryMatch,
            spotifyUri: item.libraryMatch?.spotifyUri || '',
            appleId: item.libraryMatch?.appleId || '',
            instagram: item.libraryMatch?.instagram || '',
            tiktok: item.libraryMatch?.tiktok || '',
          }],
          featured_artists: [],
          tracks: [{ title: row.title }],
          rights_certified: true,
          internal_notes: row.internal_notes || null,
          assigned_artist_name: ['manager', 'label', 'enterprise'].includes(user?.plan) ? row.primary_artist : null,
        });
        created += 1;
      } catch (err) {
        failures.push({
          row: index + 1,
          title: row.title,
          error: err.response?.data?.detail || 'Failed to create draft',
        });
      }
    }

    setResults({ created, failed: failures });
    setImporting(false);
  };

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 mb-8">
          <div>
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">Bulk Upload</h1>
            <p className="text-gray-400 mt-1">Create multiple draft releases from one CSV, then finish assets and review inside the normal release editor.</p>
          </div>
          <Button onClick={downloadTemplate} variant="outline" className="border-white/10 text-white hover:bg-white/5">
            <FileSpreadsheet className="w-4 h-4 mr-2" />
            Download Template
          </Button>
        </div>

        <div className="grid xl:grid-cols-[0.92fr_1.08fr] gap-6">
          <section className="rounded-xl border border-white/10 bg-surface p-6">
            <div className="rounded-xl border border-dashed border-[#0070f3]/35 bg-[#0070f3]/5 p-6 text-center">
              <UploadCloud className="w-10 h-10 text-[#66a8ff] mx-auto mb-4" />
              <h2 className="font-unbounded text-lg text-white mb-2">Upload Your CSV</h2>
              <p className="text-sm text-gray-400 mb-5">Required columns: `title`, `primary_artist`, `genre`, `language`, `release_date`.</p>
              <Input type="file" accept=".csv" onChange={handleFile} className="bg-surface-elevated border-white/10 text-white" />
            </div>

            <div className="mt-6 space-y-3 text-sm text-gray-300">
              <p>Bulk upload creates draft releases only.</p>
              <p>You will still finish artwork, audio, credits, and final review inside the regular upload flow.</p>
              <p>This is best for labels and managers staging a release slate quickly.</p>
            </div>
          </section>

          <section className="rounded-xl border border-white/10 bg-surface p-6">
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="font-unbounded text-lg text-white">Preview</h2>
                <p className="text-sm text-gray-400">{validRows.length} valid row{validRows.length === 1 ? '' : 's'} ready to import.</p>
              </div>
              <div className="flex gap-3">
                <Button onClick={runImport} disabled={validRows.length === 0 || importing} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                  {importing ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Importing...</> : 'Create Draft Releases'}
                </Button>
                <Button onClick={() => navigate('/music')} variant="outline" className="border-white/10 text-white hover:bg-white/5">
                  Open Music
                </Button>
              </div>
            </div>

            {rows.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-6 text-center">
                <p className="text-white font-medium mb-2">No CSV loaded yet</p>
                <p className="text-sm text-gray-400">Upload the template once you are ready to stage multiple releases.</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
                {rowAnalysis.map(({ row, isValid, issues, libraryMatch, existingMatch }, index) => {
                  return (
                    <div key={`${row.title}-${index}`} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <div className="flex items-start justify-between gap-4 mb-2">
                        <div>
                          <p className="text-white font-medium">{row.title || `Row ${index + 1}`}</p>
                          <p className="text-sm text-gray-400">{row.primary_artist || 'Missing primary artist'}</p>
                        </div>
                        <span className={`px-3 py-1 rounded-full text-xs border ${isValid ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'}`}>
                          {isValid ? 'Ready' : 'Needs Attention'}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500">{row.genre || 'No genre'} • {row.language || 'No language'} • {row.release_date || 'No date'}</p>
                      {(libraryMatch || existingMatch || issues.length > 0) && (
                        <div className="mt-3 space-y-2">
                          {libraryMatch && (
                            <div className="rounded-md border border-[#0070f3]/25 bg-[#0070f3]/10 px-3 py-2 text-xs text-blue-100 flex items-center gap-2">
                              <Link2 className="w-3.5 h-3.5 shrink-0" />
                              Matched saved artist profile for {libraryMatch.name}. Existing store links will be reused.
                            </div>
                          )}
                          {existingMatch && (
                            <div className="rounded-md border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-100 flex items-center gap-2">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              Existing release match found: {existingMatch.title} ({existingMatch.release_date})
                            </div>
                          )}
                          {issues.map((issue) => (
                            <div key={issue} className="rounded-md border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                              {issue}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {(results.created > 0 || results.failed.length > 0) && (
              <div className="mt-6 space-y-3">
                {results.created > 0 && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    Created {results.created} draft release{results.created === 1 ? '' : 's'}.
                  </div>
                )}
                {results.failed.map((item) => (
                  <div key={`${item.row}-${item.title}`} className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                    Row {item.row} ({item.title}): {item.error}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </Layout>
  );
}
