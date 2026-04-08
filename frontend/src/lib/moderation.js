export function getAcoustIdInsight(release) {
  const insight = release?.moderation_insight;
  if (!insight || insight.source !== 'acoustid') {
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
