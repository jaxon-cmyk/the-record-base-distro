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

export function getModerationChecks(release) {
  const details = release?.moderation_details || {};
  const scanDecision = details.scan_decision || null;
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
    }];

  const scanDecisionCheck = scanDecision
    ? [{
      key: 'audio-source-verification',
      label: 'Audio Source Verification',
      status: scanDecision.scan_status === 'source_mismatch' || scanDecision.scan_status === 'flagged'
        ? 'flagged'
        : scanDecision.scan_status === 'provider_unavailable'
          ? 'unavailable'
          : scanDecision.scan_status === 'auto_cleared'
            ? 'passed'
            : 'pending',
      summary: `${scanDecision.reason || 'Audio verification completed.'}${typeof scanDecision.confidence === 'number' ? ` Confidence ${scanDecision.confidence.toFixed(2)}.` : ''}${Array.isArray(scanDecision.sources_checked) && scanDecision.sources_checked.length > 0 ? ` Sources checked: ${scanDecision.sources_checked.join(', ')}.` : ''}${Array.isArray(scanDecision.evidence) && scanDecision.evidence.length > 0 ? ` Evidence items: ${scanDecision.evidence.length}.` : ''}`,
    }]
    : [];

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

    return videoChecks.concat(scanDecisionCheck).concat(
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
      label: `Track ${track.track_number} Metadata Match`,
      status: formatCheckStatus(track.metadata_match),
      summary: formatCheckSummary(track.metadata_match, 'Platform metadata scan passed.'),
    },
    {
      key: `acoustid-${track.track_number}`,
      label: `Track ${track.track_number} Chromaprint`,
      status: formatCheckStatus(track.acoustid),
      summary: formatCheckSummary(track.acoustid, 'Fingerprint scan passed.'),
    },
  ])).concat(scanDecisionCheck).concat(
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
