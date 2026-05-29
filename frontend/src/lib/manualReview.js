export const isManualReviewActive = (user) => {
  const status = (user?.manual_review_status || user?.manual_review?.status || '').toLowerCase();
  return status === 'active' || user?.manual_review?.active === true;
};

export const getManualReviewReason = (user) => (
  user?.manual_review?.reason
  || user?.manual_review_reason
  || 'We found metadata or security details that need a closer look.'
);

export const getManualReviewSupportHref = (user) => (
  user?.manual_review?.support_path || '/support/new?category=account'
);

export const getManualReviewSupportEmail = (user) => (
  user?.manual_review?.support_email || 'support@therecordbase.zohodesk.com'
);
