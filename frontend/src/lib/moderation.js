export function getAcoustIdInsight(release) {
  const insight = release?.moderation_insight;
  if (!insight || !['acoustid', 'chromaprint', 'metadata_match', 'pipeline', 'free_ai', 'audio_qc', 'similarity', 'video_qc', 'video_text_ai'].includes(insight.source)) {
    return null;
  }
  return insight;
}

export function formatAcoustIdScore(score) {
  if (typeof score !== 'number' || Number.isNaN(score)) {
    return null;
  }
  return score.toFixed(2);
}

export function getVideoScanHeadline(insight) {
  if (!insight || insight.source !== 'video_text_ai') return null;
  if (insight.status === 'passed') return 'Video frame scan passed.';
  if (insight.status === 'unavailable') return 'Video frame scan is unavailable due to provider or model setup.';
  return 'Video frame scan found visible text or overlays to review.';
}

export function getVideoScanSupportNote(insight) {
  if (!insight || insight.source !== 'video_text_ai') return null;
  if (insight.support_action) return insight.support_action;
  if (insight.status === 'unavailable' && insight.provider === 'ollama') {
    return 'This scan needs a vision-capable Ollama model such as llava or llama3.2-vision.';
  }
  return null;
}

function formatCheckStatus(result) {
  if (!result) return 'pending';
  if (result.available === false || result.auth_error) return 'unavailable';
  return result.passed === false ? 'flagged' : 'passed';
}

function formatCheckSummary(result, fallback) {
  if (!result) return fallback;
  if (result.available === false || result.auth_error) {
    return result.reason || 'This probe is unavailable until it is reconfigured.';
  }
  return result.reason || fallback;
}

function getAudioSourceScanResult(track) {
  return track?.audio_source_scan || track?.metadata_match || null;
}

function getShLabsResult(track) {
  const scan = getAudioSourceScanResult(track);
  const results = scan?.raw?.sources_checked;
  return Array.isArray(results) ? results.find((item) => item?.provider === 'shlabs') : null;
}

function formatAudioSourceScanSummary(track) {
  const result = getAudioSourceScanResult(track);
  const baseSummary = formatCheckSummary(result, 'Catalog source scan passed.');
  if (!result) return baseSummary;

  const providersChecked = Array.isArray(result.providers_checked) ? result.providers_checked : [];
  const acrcloudRan = providersChecked.includes('acrcloud');
  if (acrcloudRan) {
    return `${baseSummary} ACRCloud ran as the final scan step.`;
  }

  const skippedByEarlierFlag = (
    track?.free_ai?.passed === false
    || track?.audio_qc?.passed === false
    || track?.acoustid?.passed === false
    || track?.chromaprint?.passed === false
    || result?.passed === false
  );

  if (skippedByEarlierFlag) {
    return `${baseSummary} ACRCloud was skipped because an earlier check already flagged the track.`;
  }

  return `${baseSummary} ACRCloud did not run on this pass.`;
}

function truncateText(value, maxLength = 160) {
  const text = (value || '').toString().replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

function getAdminAiSummaryCheck(release) {
  const summary = (release?.admin_ai_summary || '').trim();
  const provider = (release?.admin_ai_summary_provider || '').trim().toLowerCase();
  const model = (release?.admin_ai_summary_model || '').trim();
  const updatedAt = release?.admin_ai_summary_updated_at
    ? new Date(release.admin_ai_summary_updated_at).toLocaleString()
    : null;

  if (!summary) {
    return {
      key: 'admin-ai-summary',
      label: 'Admin AI Summary',
      status: provider === 'disabled' || provider === 'fallback_error' ? 'unavailable' : 'pending',
      summary: release?.admin_ai_summary_note
        || release?.admin_ai_summary_error
        || 'Generate a concise AI summary for this release.',
    };
  }

  const providerLabel = provider === 'openai'
    ? 'OpenAI'
    : provider === 'fallback'
      ? 'Fallback'
      : provider === 'fallback_error'
        ? 'Fallback after error'
        : provider === 'disabled'
          ? 'Disabled'
          : provider
            ? provider.replace(/_/g, ' ')
            : 'AI';

  const providerSuffix = providerLabel ? ` (${providerLabel}${model ? ` ${model}` : ''})` : '';
  const updatedSuffix = updatedAt ? ` • Updated ${updatedAt}` : '';
  return {
    key: 'admin-ai-summary',
    label: 'Admin AI Summary',
    status: 'passed',
    summary: `${truncateText(summary)}${providerSuffix}${updatedSuffix}`,
  };
}

export function getModerationChecks(release) {
  const details = release?.moderation_details || {};
  const crossTrackFindings = Array.isArray(details.cross_track_findings) ? details.cross_track_findings : [];
  const isVideoDistribution = (release?.distribution_mode || '').toLowerCase() === 'video';
  const tracks = Array.isArray(details.tracks) && details.tracks.length > 0
    ? details.tracks
    : [{
      track_number: 1,
      title: release?.title || 'Track 1',
      free_ai: details.free_ai,
      audio_qc: details.audio_qc,
      acoustid: details.chromaprint || details.acoustid,
      metadata_match: details.metadata_match,
      audio_source_scan: details.audio_source_scan || details.metadata_match,
    }];

  if (isVideoDistribution) {
    const videoChecks = [
      {
        key: 'video-free-ai',
        label: 'Video Free AI Check',
        status: formatCheckStatus(details.free_ai),
        summary: formatCheckSummary(details.free_ai, 'Metadata heuristic scan passed.'),
      },
      {
        key: 'video-text-ai',
        label: 'Video Visual AI Scan',
        status: formatCheckStatus(details.video_text_ai),
        summary: formatCheckSummary(
          details.video_text_ai,
          details.video_text_ai?.provider && details.video_text_ai?.model
            ? `${details.video_text_ai.provider === 'ollama' ? 'Ollama' : 'OpenAI'} ${details.video_text_ai.model} reviewed sampled frames and found no concerning text.`
            : 'Sampled frame review passed.'
        ),
      },
      {
        key: 'video-file-qc',
        label: 'Video File QC',
        status: formatCheckStatus(details.video_qc),
        summary: formatCheckSummary(details.video_qc, 'Video file inspection passed.'),
      },
    ];

    return videoChecks.concat(
      crossTrackFindings.length > 0
        ? [{
          key: 'cross-track-similarity',
          label: 'Cross-Track Similarity',
          status: 'flagged',
          summary: crossTrackFindings[0],
        }]
        : []
    );
  }

  return tracks.flatMap((track) => ([
    {
      key: `free-ai-${track.track_number}`,
      label: `Track ${track.track_number} Free AI Check`,
      status: formatCheckStatus(track.free_ai),
      summary: formatCheckSummary(track.free_ai, 'Metadata heuristic scan passed.'),
    },
    {
      key: `audio-qc-${track.track_number}`,
      label: `Track ${track.track_number} Audio QC`,
      status: formatCheckStatus(track.audio_qc),
      summary: formatCheckSummary(track.audio_qc, 'Audio quality checks passed.'),
    },
    {
      key: `metadata-match-${track.track_number}`,
      label: `Track ${track.track_number} Audio Source Scan`,
      status: formatCheckStatus(getAudioSourceScanResult(track)),
      summary: formatAudioSourceScanSummary(track),
    },
    ...(getShLabsResult(track) ? [{
      key: `shlabs-${track.track_number}`,
      label: `Track ${track.track_number} SH Labs AI Detection`,
      status: getShLabsResult(track).status === 'ai_detected' ? 'flagged' : formatCheckStatus(getShLabsResult(track)),
      summary: `${getShLabsResult(track).reason || 'SH Labs completed.'} This is a manual-review signal, not a rights determination.`,
    }] : []),
    {
      key: `acoustid-${track.track_number}`,
      label: `Track ${track.track_number} Chromaprint Catalog`,
      status: formatCheckStatus(track.acoustid),
      summary: formatCheckSummary(track.acoustid, 'Fingerprint scan passed.'),
    },
  ])).concat(
    [getAdminAiSummaryCheck(release)],
    crossTrackFindings.length > 0
      ? [{
        key: 'cross-track-similarity',
        label: 'Cross-Track Similarity',
        status: 'flagged',
        summary: crossTrackFindings[0],
      }]
      : []
  );
}
