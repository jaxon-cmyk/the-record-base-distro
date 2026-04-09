import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { releasesAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import {
  UploadCloud, FileSpreadsheet, Loader2, CheckCircle2, AlertTriangle, Link2,
} from 'lucide-react';

const delimiterHelp = 'Use `|` for multiple values in one cell. For per-track sub-values, use `;`.';

const templateHeaders = [
  'title',
  'genre',
  'language',
  'release_date',
  'release_time',
  'explicit',
  'sublabel_name',
  'is_transfer',
  'original_release_date',
  'original_upc',
  'original_isrc',
  'primary_artists',
  'primary_artist_is_new',
  'primary_artist_spotify_uris',
  'primary_artist_apple_ids',
  'primary_artist_instagrams',
  'primary_artist_tiktoks',
  'featured_artists',
  'featured_artist_instagrams',
  'featured_artist_tiktoks',
  'producers',
  'remixers',
  'upc',
  'assigned_artist_name',
  'internal_notes',
  'collaborator_emails',
  'collaborator_percents',
  'track_titles',
  'track_isrcs',
  'track_genres',
  'track_languages',
  'track_songwriter_names',
  'track_credit_entries',
];

function parseCsv(text) {
  const rows = [];
  let currentRow = [];
  let currentValue = '';
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const nextChar = text[index + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentValue += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === ',' && !inQuotes) {
      currentRow.push(currentValue);
      currentValue = '';
      continue;
    }

    if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') index += 1;
      currentRow.push(currentValue);
      if (currentRow.some((item) => item.trim() !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentValue = '';
      continue;
    }

    currentValue += char;
  }

  currentRow.push(currentValue);
  if (currentRow.some((item) => item.trim() !== '')) {
    rows.push(currentRow);
  }

  if (rows.length === 0) return [];

  const [headerRow, ...dataRows] = rows;
  const headers = headerRow.map((item) => item.trim().toLowerCase());
  return dataRows.map((row) => headers.reduce((acc, header, index) => {
    acc[header] = (row[index] || '').trim();
    return acc;
  }, {}));
}

function splitCell(value = '') {
  return value
    .split('|')
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseBoolean(value = '') {
  const normalized = value.trim().toLowerCase();
  return ['true', 'yes', '1', 'y'].includes(normalized);
}

function buildPaddedList(value, targetLength) {
  const items = splitCell(value);
  return Array.from({ length: targetLength }, (_, index) => items[index] || '');
}

function buildTrackSongwriters(value, trackCount) {
  const trackGroups = buildPaddedList(value, trackCount);
  return trackGroups.map((group) => group
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean));
}

function buildTrackCredits(value, trackCount) {
  const trackGroups = buildPaddedList(value, trackCount);
  return trackGroups.map((group) => group
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .flatMap((entry) => {
      const [namePart, rolesPart] = entry.split(':');
      const name = (namePart || '').trim();
      const roles = (rolesPart || '')
        .split('+')
        .map((role) => role.trim())
        .filter(Boolean);

      if (!name || roles.length === 0) return [];
      return roles.map((role) => ({ name, role }));
    }));
}

function csvEscape(value = '') {
  const stringValue = `${value ?? ''}`;
  if (!/[",\n]/.test(stringValue)) return stringValue;
  return `"${stringValue.replace(/"/g, '""')}"`;
}

function downloadTemplate() {
  const sampleRows = [
    templateHeaders,
    [
      'Midnight Test',
      'Hip-Hop/Rap',
      'English',
      '2026-05-15',
      '00:00',
      'false',
      'After Hours',
      'false',
      '',
      '',
      '',
      'Jaxon West',
      'true',
      '',
      '',
      '@jaxonwest',
      '@jaxonwestmusic',
      'Guest Verse',
      '@guestverse',
      '@guestversemusic',
      'Avery Lane',
      '',
      '',
      'Jaxon West',
      'Priority summer single',
      'collab@example.com',
      '20',
      'Midnight Test',
      '',
      'Hip-Hop/Rap',
      'English',
      'Jaxon West;Avery Lane',
      'Jaxon West:Primary Artist+Composer;Avery Lane:Producer',
    ],
    [
      'Late Night Radio',
      'R&B/Soul',
      'English',
      '2026-05-22',
      '00:00',
      'true',
      'Holy House',
      'true',
      '2024-08-02',
      '123456789012',
      'USABC2400001',
      'Holy House Records|Jaxon West',
      'false|true',
      'spotify:artist:abc123|',
      '1616161616|',
      '@holyhouse|@jaxonwest',
      '@holyhousemusic|@jaxonwestmusic',
      'Night Guest',
      '@nightguest',
      '@nightguestmusic',
      'Jordan Keys',
      'DJ Echo',
      '890123456789',
      'Holy House Records',
      'Needs clean metadata pass before final submit',
      'writer1@example.com|producer@example.com',
      '15|10',
      'Late Night Radio|Static Bloom',
      'USABC2400001|USABC2400002',
      'R&B/Soul|R&B/Soul',
      'English|English',
      'Jaxon West;Jordan Keys|Jaxon West;Jordan Keys',
      'Jaxon West:Primary Artist+Composer;Jordan Keys:Producer|Jaxon West:Primary Artist;Jordan Keys:Composer',
    ],
  ]
    .map((row) => row.map(csvEscape).join(','))
    .join('\n');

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

function buildReleasePayload(row, libraryMatch, userPlan) {
  const primaryArtistNames = splitCell(row.primary_artists);
  const primaryArtistIsNew = buildPaddedList(row.primary_artist_is_new, primaryArtistNames.length).map(parseBoolean);
  const primarySpotifyUris = buildPaddedList(row.primary_artist_spotify_uris, primaryArtistNames.length);
  const primaryAppleIds = buildPaddedList(row.primary_artist_apple_ids, primaryArtistNames.length);
  const primaryInstagrams = buildPaddedList(row.primary_artist_instagrams, primaryArtistNames.length);
  const primaryTiktoks = buildPaddedList(row.primary_artist_tiktoks, primaryArtistNames.length);

  const featuredArtistNames = splitCell(row.featured_artists);
  const featuredInstagrams = buildPaddedList(row.featured_artist_instagrams, featuredArtistNames.length);
  const featuredTiktoks = buildPaddedList(row.featured_artist_tiktoks, featuredArtistNames.length);

  const collaboratorEmails = splitCell(row.collaborator_emails);
  const collaboratorPercents = buildPaddedList(row.collaborator_percents, collaboratorEmails.length);

  const trackTitles = splitCell(row.track_titles);
  const trackIsrcs = buildPaddedList(row.track_isrcs, trackTitles.length);
  const trackGenres = buildPaddedList(row.track_genres, trackTitles.length);
  const trackLanguages = buildPaddedList(row.track_languages, trackTitles.length);
  const trackSongwriters = buildTrackSongwriters(row.track_songwriter_names, trackTitles.length);
  const trackCredits = buildTrackCredits(row.track_credit_entries, trackTitles.length);

  const matchedPrimary = primaryArtistNames.length === 1 ? libraryMatch : null;
  const primaryArtists = primaryArtistNames.map((name, index) => ({
    name,
    isNewArtist: primaryArtistIsNew[index],
    spotifyUri: primaryArtistIsNew[index] ? null : (primarySpotifyUris[index] || matchedPrimary?.spotifyUri || null),
    appleId: primaryArtistIsNew[index] ? null : (primaryAppleIds[index] || matchedPrimary?.appleId || null),
    instagram: primaryInstagrams[index] || matchedPrimary?.instagram || null,
    tiktok: primaryTiktoks[index] || matchedPrimary?.tiktok || null,
  }));

  const featuredArtists = featuredArtistNames.map((name, index) => ({
    name,
    instagram: featuredInstagrams[index] || null,
    tiktok: featuredTiktoks[index] || null,
  }));

  return {
    title: row.title,
    genre: row.genre,
    language: row.language || 'English',
    release_date: row.release_date,
    release_time: row.release_time || '00:00',
    explicit: parseBoolean(row.explicit),
    sublabel_name: row.sublabel_name || null,
    is_transfer: parseBoolean(row.is_transfer),
    original_release_date: row.original_release_date || null,
    original_upc: row.original_upc || null,
    original_isrc: row.original_isrc || null,
    primary_artists: primaryArtists,
    featured_artists: featuredArtists,
    producers: splitCell(row.producers),
    remixers: splitCell(row.remixers),
    spotify_uri: primaryArtists.find((artist) => artist.spotifyUri)?.spotifyUri || null,
    apple_uri: primaryArtists.find((artist) => artist.appleId)?.appleId || null,
    upc: row.upc || null,
    rights_certified: true,
    internal_notes: row.internal_notes || null,
    assigned_artist_name: ['manager', 'label', 'enterprise'].includes(userPlan) ? (row.assigned_artist_name || primaryArtistNames[0] || null) : null,
    tracks: trackTitles.map((title, index) => ({
      title,
      isrc: trackIsrcs[index] || null,
      songwriter_names: trackSongwriters[index] || [],
      credits: trackCredits[index] || [],
      track_number: index + 1,
      genre: trackGenres[index] || row.genre,
      language: trackLanguages[index] || row.language || 'English',
    })),
    collaborator_splits: collaboratorEmails.map((email, index) => ({
      email: email.toLowerCase(),
      share_percent: Number(collaboratorPercents[index] || 0),
    })).filter((split) => split.email && split.share_percent > 0),
    is_new_artist: primaryArtists.some((artist) => artist.isNewArtist),
  };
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
    const primaryArtists = splitCell(row.primary_artists);
    const primaryArtistFlags = splitCell(row.primary_artist_is_new);
    const primarySpotifyUris = splitCell(row.primary_artist_spotify_uris);
    const primaryAppleIds = splitCell(row.primary_artist_apple_ids);
    const primaryInstagrams = splitCell(row.primary_artist_instagrams);
    const primaryTiktoks = splitCell(row.primary_artist_tiktoks);
    const featuredArtists = splitCell(row.featured_artists);
    const featuredInstagrams = splitCell(row.featured_artist_instagrams);
    const featuredTiktoks = splitCell(row.featured_artist_tiktoks);
    const collaboratorEmails = splitCell(row.collaborator_emails);
    const collaboratorPercents = splitCell(row.collaborator_percents);
    const trackTitles = splitCell(row.track_titles);
    const trackIsrcs = splitCell(row.track_isrcs);
    const trackGenres = splitCell(row.track_genres);
    const trackLanguages = splitCell(row.track_languages);
    const trackSongwriterGroups = splitCell(row.track_songwriter_names);
    const trackCreditGroups = splitCell(row.track_credit_entries);

    if (!row.title) issues.push('Missing title');
    if (!row.genre) issues.push('Missing genre');
    if (!row.language) issues.push('Missing language');
    if (!row.release_date) issues.push('Missing release date');
    if (primaryArtists.length === 0) issues.push('Missing primary artists');
    if (trackTitles.length === 0) issues.push('Missing track titles');

    if (primaryArtistFlags.length > primaryArtists.length) issues.push('Too many primary artist new/existing flags');
    if (primarySpotifyUris.length > primaryArtists.length) issues.push('Too many Spotify artist links');
    if (primaryAppleIds.length > primaryArtists.length) issues.push('Too many Apple artist links');
    if (primaryInstagrams.length > primaryArtists.length) issues.push('Too many primary artist Instagram handles');
    if (primaryTiktoks.length > primaryArtists.length) issues.push('Too many primary artist TikTok handles');
    if (featuredInstagrams.length > featuredArtists.length) issues.push('Too many featured artist Instagram handles');
    if (featuredTiktoks.length > featuredArtists.length) issues.push('Too many featured artist TikTok handles');
    if (trackIsrcs.length > trackTitles.length) issues.push('Too many track ISRC values');
    if (trackGenres.length > trackTitles.length) issues.push('Too many track genre values');
    if (trackLanguages.length > trackTitles.length) issues.push('Too many track language values');
    if (trackSongwriterGroups.length > trackTitles.length) issues.push('Too many track songwriter groups');
    if (trackCreditGroups.length > trackTitles.length) issues.push('Too many track credit groups');

    if (parseBoolean(row.is_transfer)) {
      if (!row.original_release_date) issues.push('Transfer release is missing original release date');
      if (!row.original_upc) issues.push('Transfer release is missing original UPC');
      if (!row.original_isrc) issues.push('Transfer release is missing original ISRC');
    }

    if (collaboratorEmails.length !== collaboratorPercents.length) {
      issues.push('Collaborator emails and percents must have the same number of entries');
    }
    const splitTotal = collaboratorPercents.reduce((sum, item) => sum + (Number(item) || 0), 0);
    if (splitTotal > 100) issues.push('Collaborator percents exceed 100%');

    const badCreditEntry = trackCreditGroups.some((group) => group
      .split(';')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .some((entry) => !entry.includes(':') || entry.endsWith(':')));
    if (badCreditEntry) issues.push('Track credit entries must use Name:Role or Name:Role1+Role2 format');

    const duplicateInCsv = rows.findIndex((candidate, candidateIndex) => (
      candidateIndex !== index
      && candidate.title === row.title
      && candidate.release_date === row.release_date
      && candidate.primary_artists === row.primary_artists
    ));
    if (duplicateInCsv >= 0) issues.push('Duplicate row in CSV');

    const primaryArtistName = primaryArtists[0] || '';
    const existingMatch = existingReleases.find((release) => (
      (release.title || '').trim().toLowerCase() === (row.title || '').trim().toLowerCase()
      && (release.release_date || '') === (row.release_date || '')
      && (release.primary_artists || []).some((artist) => artist.trim().toLowerCase() === primaryArtistName.trim().toLowerCase())
    ));
    if (existingMatch) issues.push('Looks like an existing release already matches this row');

    const libraryMatch = artistLibrary.find((artist) => (artist.name || '').trim().toLowerCase() === primaryArtistName.trim().toLowerCase()) || null;

    return {
      row,
      issues,
      isValid: issues.length === 0,
      libraryMatch,
      existingMatch,
      primaryArtistName,
      trackCount: trackTitles.length,
    };
  }), [rows, artistLibrary, existingReleases]);

  const validRows = useMemo(() => rowAnalysis.filter((item) => item.isValid), [rowAnalysis]);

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

    for (const item of validRows) {
      const row = item.row;
      try {
        await releasesAPI.create(buildReleasePayload(row, item.libraryMatch, user?.plan));
        created += 1;
      } catch (err) {
        failures.push({
          row: row.title,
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
            <p className="text-gray-400 mt-1">Create release drafts from a CSV that mirrors the full metadata side of the upload process.</p>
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
              <p className="text-sm text-gray-400 mb-3">The template now covers release metadata, artist mapping, transfer data, splits, and track-level credits.</p>
              <p className="text-xs text-gray-500 mb-5">{delimiterHelp}</p>
              <Input type="file" accept=".csv" onChange={handleFile} className="bg-surface-elevated border-white/10 text-white" />
            </div>

            <div className="mt-6 space-y-3 text-sm text-gray-300">
              <p>Bulk upload still creates draft releases only.</p>
              <p>Artwork, audio files, and file replacements still happen in the normal upload editor after draft creation.</p>
              <p>Use `Name:Role1+Role2` inside `track_credit_entries`, then separate multiple credits on the same track with `;`.</p>
            </div>

            <div className="mt-6 rounded-lg border border-white/10 bg-surface-elevated p-4">
              <p className="text-sm font-medium text-white mb-3">Template Columns</p>
              <div className="flex flex-wrap gap-2">
                {templateHeaders.map((header) => (
                  <span key={header} className="rounded-full border border-white/10 bg-black/20 px-3 py-1 text-xs text-gray-300">
                    {header}
                  </span>
                ))}
              </div>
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
                <p className="text-sm text-gray-400">Upload the updated template once you are ready to stage multiple releases.</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[30rem] overflow-y-auto pr-1">
                {rowAnalysis.map((item, index) => (
                  <div key={`${item.row.title}-${index}`} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <div className="flex items-start justify-between gap-4 mb-2">
                      <div>
                        <p className="text-white font-medium">{item.row.title || `Row ${index + 1}`}</p>
                        <p className="text-sm text-gray-400">{item.primaryArtistName || 'Missing primary artist'} • {item.trackCount} track{item.trackCount === 1 ? '' : 's'}</p>
                      </div>
                      <span className={`px-3 py-1 rounded-full text-xs border ${item.isValid ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'}`}>
                        {item.isValid ? 'Ready' : 'Needs Attention'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500">{item.row.genre || 'No genre'} • {item.row.language || 'No language'} • {item.row.release_date || 'No date'} • {item.row.explicit || 'explicit not set'}</p>
                    {(item.libraryMatch || item.existingMatch || item.issues.length > 0) && (
                      <div className="mt-3 space-y-2">
                        {item.libraryMatch && (
                          <div className="rounded-md border border-[#0070f3]/25 bg-[#0070f3]/10 px-3 py-2 text-xs text-blue-100 flex items-center gap-2">
                            <Link2 className="w-3.5 h-3.5 shrink-0" />
                            Matched saved artist profile for {item.libraryMatch.name}. Existing artist links are reused where the CSV is blank.
                          </div>
                        )}
                        {item.existingMatch && (
                          <div className="rounded-md border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-100 flex items-center gap-2">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            Existing release match found: {item.existingMatch.title} ({item.existingMatch.release_date})
                          </div>
                        )}
                        {item.issues.map((issue) => (
                          <div key={issue} className="rounded-md border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                            {issue}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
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
                  <div key={`${item.row}-${item.error}`} className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                    {item.row}: {item.error}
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
