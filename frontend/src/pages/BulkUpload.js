import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { EnterpriseShell } from '../components/EnterpriseShell';
import { releasesAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { getEffectivePlan, hasEnterprisePortalAccess } from '../lib/entitlements';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import {
  UploadCloud, FileSpreadsheet, Loader2, CheckCircle2, AlertTriangle, Link2, BookOpen,
} from 'lucide-react';
import ManualReviewNotice from '../components/ManualReviewNotice';
import UploadHowToGuide from '../components/UploadHowToGuide';
import { isManualReviewActive } from '../lib/manualReview';

const csvPattern = /[",\n]/;
const multiValueHelp = 'Use `;` inside a cell for multiple people or values. Each CSV row represents one track.';
const creditHelp = 'Track credits accept `Name (Role)` or `Name:Role`, separated with `;`.';

const templateHeaders = [
  'release_key',
  'release_title',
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
  'track_number',
  'track_title',
  'track_isrc',
  'track_genre',
  'track_language',
  'track_songwriter_names',
  'track_credit_entries',
];

const releaseLevelFields = [
  'release_title',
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
  'upc',
  'assigned_artist_name',
  'internal_notes',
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

  const isPendingReleaseExport = (
    headers[0] === 'release status'
    && headers[1] === 'release id'
    && headers[2] === 'art'
    && headers.includes('release_key')
    && headers.includes('track_credit_entries')
  );

  if (isPendingReleaseExport) {
    return dataRows.map((row, rowIndex) => templateHeaders.reduce((acc, field, fieldIndex) => {
      acc[field] = (row[fieldIndex + 3] || '').trim();
      acc.__rowNumber = rowIndex + 2;
      return acc;
    }, {}));
  }

  return dataRows.map((row, rowIndex) => headers.reduce((acc, header, index) => {
    acc[header] = (row[index] || '').trim();
    acc.__rowNumber = rowIndex + 2;
    return acc;
  }, {}));
}

function csvEscape(value = '') {
  const stringValue = `${value ?? ''}`;
  if (!csvPattern.test(stringValue)) return stringValue;
  return `"${stringValue.replace(/"/g, '""')}"`;
}

function listFromCell(value = '') {
  return value
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseBoolean(value = '') {
  const normalized = value.trim().toLowerCase();
  return ['true', 'yes', '1', 'y'].includes(normalized);
}

function buildPaddedList(value, targetLength) {
  const items = listFromCell(value);
  return Array.from({ length: targetLength }, (_, index) => items[index] || '');
}

function getFirstNonEmptyValue(rows, field) {
  return rows.find((row) => (row[field] || '').trim())?.[field] || '';
}

function collectUniqueCellValues(rows, field) {
  const values = new Map();

  rows.forEach((row) => {
    listFromCell(row[field]).forEach((value) => {
      const key = value.trim().toLowerCase();
      if (!key || values.has(key)) return;
      values.set(key, value);
    });
  });

  return Array.from(values.values());
}

function collectFeaturedArtists(rows) {
  const featuredByName = new Map();

  rows.forEach((row) => {
    const names = listFromCell(row.featured_artists);
    const instagrams = buildPaddedList(row.featured_artist_instagrams, names.length);
    const tiktoks = buildPaddedList(row.featured_artist_tiktoks, names.length);

    names.forEach((name, index) => {
      const key = name.trim().toLowerCase();
      if (!key) return;

      const existing = featuredByName.get(key);
      if (existing) {
        if (!existing.instagram && instagrams[index]) existing.instagram = instagrams[index];
        if (!existing.tiktok && tiktoks[index]) existing.tiktok = tiktoks[index];
        return;
      }

      featuredByName.set(key, {
        name,
        instagram: instagrams[index] || null,
        tiktok: tiktoks[index] || null,
      });
    });
  });

  return Array.from(featuredByName.values());
}

function collectCollaboratorSplits(rows) {
  const splitsByEmail = new Map();
  const issues = [];

  rows.forEach((row) => {
    const emails = listFromCell(row.collaborator_emails);
    const percents = listFromCell(row.collaborator_percents);
    const paddedPercents = buildPaddedList(row.collaborator_percents, emails.length);

    if (percents.length > emails.length) {
      issues.push(`Row ${row.__rowNumber} has more collaborator percents than collaborator emails`);
    }

    emails.forEach((email, index) => {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail) return;

      const percentValue = paddedPercents[index];
      const numericPercent = percentValue === '' ? 0 : Number(percentValue);
      if (Number.isNaN(numericPercent)) {
        issues.push(`Row ${row.__rowNumber} has an invalid collaborator percent for ${email}`);
        return;
      }

      const existing = splitsByEmail.get(normalizedEmail);
      if (existing) {
        if (
          percentValue !== ''
          && existing.rawPercent !== ''
          && Number(existing.rawPercent) !== numericPercent
        ) {
          issues.push(`Collaborator percent for ${email} must match across rows for the same release`);
        }
        if (existing.rawPercent === '' && percentValue !== '') {
          existing.rawPercent = percentValue;
          existing.share_percent = numericPercent;
        }
        return;
      }

      splitsByEmail.set(normalizedEmail, {
        email: normalizedEmail,
        rawPercent: percentValue,
        share_percent: numericPercent,
      });
    });
  });

  return {
    splits: Array.from(splitsByEmail.values()).map(({ email, share_percent }) => ({
      email,
      share_percent,
    })),
    issues,
  };
}

function parseTrackCredits(value = '') {
  return listFromCell(value).flatMap((entry) => {
    const bracketMatch = entry.match(/^(.*?)\s*\((.*?)\)$/);
    if (bracketMatch) {
      const name = bracketMatch[1].trim();
      const roles = bracketMatch[2]
        .split(/[,+]/)
        .map((role) => role.trim())
        .filter(Boolean);
      if (!name || roles.length === 0) return [];
      return roles.map((role) => ({ name, role }));
    }

    const colonMatch = entry.match(/^(.*?):(.*)$/);
    if (colonMatch) {
      const name = colonMatch[1].trim();
      const roles = colonMatch[2]
        .split(/[,+]/)
        .map((role) => role.trim())
        .filter(Boolean);
      if (!name || roles.length === 0) return [];
      return roles.map((role) => ({ name, role }));
    }

    return [{ __invalid: entry }];
  });
}

function validateCreditEntries(value = '') {
  return parseTrackCredits(value).every((credit) => !credit.__invalid);
}

function buildGroupKey(row) {
  return (row.release_key || `${row.release_title}__${row.release_date}__${row.primary_artists}`).trim().toLowerCase();
}

function buildTemplateRows() {
  return [
    templateHeaders,
    [
      'midnight-test-2026',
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
      '1',
      'Midnight Test',
      '',
      '',
      '',
      'Jaxon West; Avery Lane',
      'Jaxon West (Primary Artist); Avery Lane (Producer)',
    ],
    [
      'late-night-radio-2026',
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
      'Holy House Records; Jaxon West',
      'false; true',
      'spotify:artist:abc123;',
      '1616161616;',
      '@holyhouse; @jaxonwest',
      '@holyhousemusic; @jaxonwestmusic',
      'Night Guest',
      '@nightguest',
      '@nightguestmusic',
      'Jordan Keys',
      'DJ Echo',
      '890123456789',
      'Holy House Records',
      'Needs clean metadata pass before final submit',
      'writer1@example.com; producer@example.com',
      '15; 10',
      '1',
      'Late Night Radio',
      'USABC2400001',
      '',
      '',
      'Jaxon West; Jordan Keys',
      'Jaxon West (Primary Artist); Jordan Keys (Producer, Composer)',
    ],
    [
      'late-night-radio-2026',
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
      'Holy House Records; Jaxon West',
      'false; true',
      'spotify:artist:abc123;',
      '1616161616;',
      '@holyhouse; @jaxonwest',
      '@holyhousemusic; @jaxonwestmusic',
      'Night Guest',
      '@nightguest',
      '@nightguestmusic',
      'Jordan Keys',
      'DJ Echo',
      '890123456789',
      'Holy House Records',
      'Needs clean metadata pass before final submit',
      'writer1@example.com; producer@example.com',
      '15; 10',
      '2',
      'Static Bloom',
      'USABC2400002',
      '',
      '',
      'Jaxon West; Jordan Keys',
      'Jaxon West (Primary Artist); Jordan Keys (Composer)',
    ],
  ];
}

function downloadTemplate() {
  const sampleRows = buildTemplateRows()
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

function aggregateReleaseRows(rows) {
  const grouped = new Map();

  rows.forEach((row) => {
    const key = buildGroupKey(row);
    if (!grouped.has(key)) {
      grouped.set(key, {
        key,
        rows: [],
        firstRow: row,
      });
    }
    grouped.get(key).rows.push(row);
  });

  return Array.from(grouped.values()).map((group) => {
    const issues = [];
    const { firstRow } = group;
    const mergedRow = {
      ...firstRow,
      ...Object.fromEntries(templateHeaders.map((field) => [field, getFirstNonEmptyValue(group.rows, field)])),
    };
    const primaryArtists = listFromCell(mergedRow.primary_artists);
    const featuredArtists = collectFeaturedArtists(group.rows);
    const producers = collectUniqueCellValues(group.rows, 'producers');
    const remixers = collectUniqueCellValues(group.rows, 'remixers');
    const { splits: collaboratorSplits, issues: collaboratorIssues } = collectCollaboratorSplits(group.rows);
    issues.push(...collaboratorIssues);

    if (!mergedRow.release_title) issues.push('Missing release title');
    if (!mergedRow.genre) issues.push('Missing genre');
    if (!mergedRow.language) issues.push('Missing language');
    if (!mergedRow.release_date) issues.push('Missing release date');
    if (primaryArtists.length === 0) issues.push('Missing primary artists');

    const primaryArtistFlags = listFromCell(mergedRow.primary_artist_is_new);
    const primarySpotifyUris = listFromCell(mergedRow.primary_artist_spotify_uris);
    const primaryAppleIds = listFromCell(mergedRow.primary_artist_apple_ids);
    const primaryInstagrams = listFromCell(mergedRow.primary_artist_instagrams);
    const primaryTiktoks = listFromCell(mergedRow.primary_artist_tiktoks);

    if (primaryArtistFlags.length > primaryArtists.length) issues.push('Primary artist status columns should line up with primary artists');
    if (primarySpotifyUris.length > primaryArtists.length) issues.push('Primary artist Spotify links should line up with primary artists');
    if (primaryAppleIds.length > primaryArtists.length) issues.push('Primary artist Apple IDs should line up with primary artists');
    if (primaryInstagrams.length > primaryArtists.length) issues.push('Primary artist Instagram handles should line up with primary artists');
    if (primaryTiktoks.length > primaryArtists.length) issues.push('Primary artist TikTok handles should line up with primary artists');

    const splitTotal = collaboratorSplits.reduce((sum, item) => sum + (Number(item.share_percent) || 0), 0);
    if (splitTotal > 100) issues.push('Collaborator percents cannot exceed 100%');

    if (parseBoolean(mergedRow.is_transfer)) {
      if (!mergedRow.original_release_date) issues.push('Transfer releases need an original release date');
      if (!mergedRow.original_upc) issues.push('Transfer releases need an original UPC');
      if (!mergedRow.original_isrc) issues.push('Transfer releases need an original ISRC');
    }

    releaseLevelFields.forEach((field) => {
      const normalizedValues = Array.from(new Set(group.rows
        .map((row) => (row[field] || '').trim())
        .filter(Boolean)));
      if (normalizedValues.length > 1) {
        issues.push(`Release column \`${field}\` should match on every row for the same release`);
      }
    });

    const tracks = group.rows.map((row, index) => {
      const trackNumber = Number(row.track_number || index + 1);
      const trackCreditsValid = validateCreditEntries(row.track_credit_entries || '');
      const rowFeaturedArtists = listFromCell(row.featured_artists);
      const rowFeaturedInstagrams = listFromCell(row.featured_artist_instagrams);
      const rowFeaturedTiktoks = listFromCell(row.featured_artist_tiktoks);
      if (!row.track_title) {
        issues.push(`Row ${row.__rowNumber} is missing a track title`);
      }
      if (!trackCreditsValid) {
        issues.push(`Row ${row.__rowNumber} has invalid track credits. Use "Name (Role)" entries separated by semicolons`);
      }
      if (rowFeaturedInstagrams.length > rowFeaturedArtists.length) {
        issues.push(`Row ${row.__rowNumber} has more featured artist Instagram handles than featured artists`);
      }
      if (rowFeaturedTiktoks.length > rowFeaturedArtists.length) {
        issues.push(`Row ${row.__rowNumber} has more featured artist TikTok handles than featured artists`);
      }

      return {
        rowNumber: row.__rowNumber,
        trackNumber,
        title: row.track_title,
        isrc: row.track_isrc || null,
        genre: row.track_genre || mergedRow.genre,
        language: row.track_language || mergedRow.language || 'English',
        songwriterNames: listFromCell(row.track_songwriter_names),
        credits: parseTrackCredits(row.track_credit_entries || '').filter((credit) => !credit.__invalid),
      };
    });

    const duplicateTrackNumbers = tracks.findIndex((track, index) => (
      tracks.findIndex((candidate) => candidate.trackNumber === track.trackNumber) !== index
    ));
    if (duplicateTrackNumbers >= 0) issues.push('Track numbers must be unique inside a release');

    const sortedTracks = [...tracks].sort((a, b) => a.trackNumber - b.trackNumber);
    const uniqueIssues = Array.from(new Set(issues));

    return {
      key: group.key,
      row: mergedRow,
      issues: uniqueIssues,
      isValid: uniqueIssues.length === 0,
      primaryArtistName: primaryArtists[0] || '',
      trackCount: sortedTracks.length,
      tracks: sortedTracks,
      primaryArtists,
      collaboratorSplits,
      featuredArtists,
      producers,
      remixers,
    };
  });
}

function buildReleasePayload(item, libraryMatch, userPlan) {
  const { row, tracks } = item;
  const primaryArtistNames = listFromCell(row.primary_artists);
  const primaryArtistIsNew = buildPaddedList(row.primary_artist_is_new, primaryArtistNames.length).map(parseBoolean);
  const primarySpotifyUris = buildPaddedList(row.primary_artist_spotify_uris, primaryArtistNames.length);
  const primaryAppleIds = buildPaddedList(row.primary_artist_apple_ids, primaryArtistNames.length);
  const primaryInstagrams = buildPaddedList(row.primary_artist_instagrams, primaryArtistNames.length);
  const primaryTiktoks = buildPaddedList(row.primary_artist_tiktoks, primaryArtistNames.length);

  const matchedPrimary = primaryArtistNames.length === 1 ? libraryMatch : null;
  const primaryArtists = primaryArtistNames.map((name, index) => ({
    name,
    isNewArtist: primaryArtistIsNew[index],
    spotifyUri: primaryArtistIsNew[index] ? null : (primarySpotifyUris[index] || matchedPrimary?.spotifyUri || null),
    appleId: primaryArtistIsNew[index] ? null : (primaryAppleIds[index] || matchedPrimary?.appleId || null),
    instagram: primaryInstagrams[index] || matchedPrimary?.instagram || null,
    tiktok: primaryTiktoks[index] || matchedPrimary?.tiktok || null,
  }));

  return {
    title: row.release_title,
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
    featured_artists: item.featuredArtists,
    producers: item.producers,
    remixers: item.remixers,
    spotify_uri: primaryArtists.find((artist) => artist.spotifyUri)?.spotifyUri || null,
    apple_uri: primaryArtists.find((artist) => artist.appleId)?.appleId || null,
    upc: row.upc || null,
    rights_certified: true,
    import_source: 'bulk_upload',
    internal_notes: row.internal_notes || null,
    assigned_artist_name: ['manager', 'label', 'enterprise'].includes(userPlan) ? (row.assigned_artist_name || primaryArtistNames[0] || null) : null,
    tracks: tracks.map((track) => ({
      title: track.title,
      isrc: track.isrc,
      songwriter_names: track.songwriterNames,
      credits: track.credits,
      track_number: track.trackNumber,
      genre: track.genre,
      language: track.language,
    })),
    collaborator_splits: item.collaboratorSplits.filter((split) => split.email && split.share_percent > 0),
    is_new_artist: primaryArtists.some((artist) => artist.isNewArtist),
  };
}

export default function BulkUpload({ enterpriseMode = false }) {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const manualReviewLocked = isManualReviewActive(user);
  const isEnterprisePortal = enterpriseMode || hasEnterprisePortalAccess(user);
  const Shell = isEnterprisePortal ? EnterpriseShell : Layout;
  const shellProps = isEnterprisePortal ? {
    title: 'Enterprise Batch Import',
    subtitle: 'Stage release rows for the enterprise catalog without touching the consumer upload flow.',
    status: 'Enterprise Portal Online',
    labelName: user?.label_name || user?.artist_name || 'Enterprise Portal',
    profileName: user?.label_name || user?.artist_name || 'Enterprise Portal',
    actions: (
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
          <Link to="/enterprise/upload">
            Back to Enterprise Upload
          </Link>
        </Button>
        <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
          <Link to="/enterprise/dashboard">
            Dashboard
          </Link>
        </Button>
      </div>
    ),
  } : {};
  const [rows, setRows] = useState([]);
  const [importing, setImporting] = useState(false);
  const [results, setResults] = useState({ created: 0, failed: [] });
  const [artistLibrary, setArtistLibrary] = useState([]);
  const [existingReleases, setExistingReleases] = useState([]);
  const [uploadGuideOpen, setUploadGuideOpen] = useState(false);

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

  const releaseAnalysis = useMemo(() => aggregateReleaseRows(rows).map((item) => {
    const existingMatch = existingReleases.find((release) => (
      (release.title || '').trim().toLowerCase() === (item.row.release_title || '').trim().toLowerCase()
      && (release.release_date || '') === (item.row.release_date || '')
      && (release.primary_artists || []).some((artist) => artist.trim().toLowerCase() === item.primaryArtistName.trim().toLowerCase())
    ));

    const libraryMatch = artistLibrary.find((artist) => (
      (artist.name || '').trim().toLowerCase() === item.primaryArtistName.trim().toLowerCase()
    )) || null;

    const issues = [...item.issues];
    if (existingMatch) issues.push('Looks like an existing release already matches this import');

    return {
      ...item,
      issues: Array.from(new Set(issues)),
      isValid: !existingMatch && item.issues.length === 0,
      existingMatch,
      libraryMatch,
    };
  }), [rows, artistLibrary, existingReleases]);

  const validRows = useMemo(() => releaseAnalysis.filter((item) => item.isValid), [releaseAnalysis]);

  const handleFile = async (event) => {
    if (manualReviewLocked) return;
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRows(parseCsv(text));
    setResults({ created: 0, failed: [] });
  };

  const runImport = async () => {
    if (manualReviewLocked) return;
    setImporting(true);
    const failures = [];
    let created = 0;
    const effectivePlan = getEffectivePlan(user);

    for (const item of validRows) {
      try {
        await releasesAPI.create(buildReleasePayload(item, item.libraryMatch, effectivePlan));
        created += 1;
      } catch (err) {
        failures.push({
          row: item.row.release_title,
          error: err.response?.data?.detail || 'Failed to create draft',
        });
      }
    }

    setResults({ created, failed: failures });
    setImporting(false);
  };

  return (
    <Shell {...shellProps}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 mb-8">
          <div>
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">
              {isEnterprisePortal ? 'Enterprise Batch Import' : 'Bulk Upload'}
            </h1>
            <p className="text-gray-400 mt-1">
              {isEnterprisePortal
                ? 'Import release rows for the enterprise catalog, with each CSV row driving a single track inside the private portal.'
                : 'Import one row per track, grouped by release, so your CSV behaves like a real release operations sheet.'}
            </p>
          </div>
          <div className="grid gap-3 sm:flex">
            <Button
              type="button"
              onClick={() => setUploadGuideOpen(true)}
              variant="outline"
              className="border-[#0070f3]/25 bg-[#0070f3]/5 text-[#b8d8ff] hover:bg-[#0070f3]/10 hover:text-white"
              data-testid="open-bulk-upload-guide"
            >
              <BookOpen className="mr-2 h-4 w-4" />
              How to bulk upload
            </Button>
            <Button onClick={downloadTemplate} variant="outline" className="border-white/10 text-white hover:bg-white/5">
              <FileSpreadsheet className="w-4 h-4 mr-2" />
              {isEnterprisePortal ? 'Download Enterprise Template' : 'Download Template'}
            </Button>
          </div>
        </div>

        {manualReviewLocked && <ManualReviewNotice user={user} className="mb-6" />}

        <div className="grid xl:grid-cols-[0.92fr_1.08fr] gap-6">
          <section className="rounded-xl border border-white/10 bg-surface p-6">
            <div className="rounded-xl border border-dashed border-[#0070f3]/35 bg-[#0070f3]/5 p-6 text-center">
              <UploadCloud className="w-10 h-10 text-[#66a8ff] mx-auto mb-4" />
              <h2 className="font-unbounded text-lg text-white mb-2">
                {isEnterprisePortal ? 'Upload Enterprise CSV' : 'Upload Your CSV'}
              </h2>
              <p className="text-sm text-gray-400 mb-3">
                {isEnterprisePortal
                  ? 'Use one row per track. Repeat release fields on each row and keep all tracks for the same enterprise release under the same `release_key`.'
                  : 'Use one row per track. Repeat release fields on each row and keep all tracks for the same release under the same `release_key`.'}
              </p>
              <p className="text-xs text-gray-500 mb-2">{multiValueHelp}</p>
              <p className="text-xs text-gray-500 mb-5">{creditHelp}</p>
              <Input type="file" accept=".csv" onChange={handleFile} disabled={manualReviewLocked} className="bg-surface-elevated border-white/10 text-white" />
            </div>

            <div className="mt-6 space-y-3 text-sm text-gray-300">
              <p>Bulk import still creates draft releases only.</p>
              <p>
                {isEnterprisePortal
                  ? 'Artwork, audio files, replacements, and final approval all continue inside the enterprise portal after the draft is created.'
                  : 'Artwork, audio files, and replacements still happen in the normal upload editor after the draft is created.'}
              </p>
              <p>
                {isEnterprisePortal
                  ? 'This format is row-based so enterprise ops teams can manage large batches in Excel, Sheets, or export files.'
                  : 'This format is now row-based instead of nested inside cells, which makes it much easier to manage in Excel, Sheets, or exported ops files.'}
              </p>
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
                <p className="text-sm text-gray-400">{validRows.length} valid release{validRows.length === 1 ? '' : 's'} ready to import.</p>
              </div>
              <div className="flex gap-3">
                <Button onClick={runImport} disabled={manualReviewLocked || validRows.length === 0 || importing} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                  {importing
                    ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Importing...</>
                    : (isEnterprisePortal ? 'Create Enterprise Drafts' : 'Create Draft Releases')}
                </Button>
                <Button onClick={() => navigate(isEnterprisePortal ? '/enterprise/dashboard' : '/music')} variant="outline" className="border-white/10 text-white hover:bg-white/5">
                  {isEnterprisePortal ? 'Open Dashboard' : 'Open Music'}
                </Button>
              </div>
            </div>

            {rows.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-6 text-center">
                <p className="text-white font-medium mb-2">No CSV loaded yet</p>
                <p className="text-sm text-gray-400">Upload the updated template when you are ready to stage multiple releases.</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[30rem] overflow-y-auto pr-1">
                {releaseAnalysis.map((item, index) => (
                  <div key={`${item.key}-${index}`} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <div className="flex items-start justify-between gap-4 mb-2">
                      <div>
                        <p className="text-white font-medium">{item.row.release_title || `Release ${index + 1}`}</p>
                        <p className="text-sm text-gray-400">{item.primaryArtistName || 'Missing primary artist'} • {item.trackCount} track{item.trackCount === 1 ? '' : 's'}</p>
                      </div>
                      <span className={`px-3 py-1 rounded-full text-xs border ${item.isValid ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'}`}>
                        {item.isValid ? 'Ready' : 'Needs Attention'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500">{item.row.genre || 'No genre'} • {item.row.language || 'No language'} • {item.row.release_date || 'No date'} • key: {item.row.release_key || 'auto-grouped'}</p>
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
      <UploadHowToGuide
        user={user}
        refreshUser={refreshUser}
        autoPrompt={!manualReviewLocked && user?.role !== 'viewer'}
        guideOpen={uploadGuideOpen}
        onGuideOpenChange={setUploadGuideOpen}
        guideType="bulk"
      />
    </Shell>
  );
}
