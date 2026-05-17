export const supportCategories = [
  {
    key: 'release_review',
    label: 'Release Review',
    department: 'Release Support',
    description: 'Metadata, artwork, review timing, approvals, or release readiness.',
    priority: 'normal',
  },
  {
    key: 'store_rejection',
    label: 'Store Rejection',
    department: 'Store Rejections',
    description: 'A DSP rejected, delayed, or flagged your release.',
    priority: 'high',
  },
  {
    key: 'payouts',
    label: 'Payouts / Bank',
    department: 'Payments & Royalties',
    description: 'Withdrawals, royalty balance, tax compliance, or bank issues.',
    priority: 'high',
  },
  {
    key: 'billing',
    label: 'Billing',
    department: 'Billing',
    description: 'Plan changes, failed payments, receipts, or subscription questions.',
    priority: 'normal',
  },
  {
    key: 'content_id',
    label: 'Content ID',
    department: 'Content ID',
    description: 'Claims, disputes, whitelisting, or content ownership review.',
    priority: 'high',
  },
  {
    key: 'youtube_oac',
    label: 'YouTube / OAC',
    department: 'YouTube / OAC',
    description: 'Official Artist Channel, topic channel, or YouTube artist mapping help.',
    priority: 'normal',
  },
  {
    key: 'lyrics',
    label: 'Lyrics',
    department: 'Lyrics',
    description: 'Lyrics delivery, synced lyrics, rejected lyrics, or credit corrections.',
    priority: 'normal',
  },
  {
    key: 'account_access',
    label: 'Account Access',
    department: 'Account Access',
    description: 'Login, invite, team access, verification, or account settings help.',
    priority: 'normal',
  },
  {
    key: 'migration',
    label: 'Migration Help',
    department: 'Catalog Migration',
    description: 'Moving from another distributor while preserving UPCs and ISRCs.',
    priority: 'high',
  },
  {
    key: 'label_enterprise',
    label: 'Label / Enterprise',
    department: 'Label / Enterprise Support',
    description: 'Roster, team workflow, branding, or enterprise access support.',
    priority: 'high',
  },
  {
    key: 'general',
    label: 'General Support',
    department: 'General Support',
    description: 'Anything that does not fit the other support paths.',
    priority: 'normal',
  },
];

export const supportCategoryMap = supportCategories.reduce((acc, category) => {
  acc[category.key] = category;
  return acc;
}, {});

export const deskStatuses = {
  new: { label: 'New', tone: 'text-[#66a8ff]', pill: 'border-[#66a8ff]/25 bg-[#0070f3]/10 text-[#c7ddff]' },
  triaged: { label: 'Triaged', tone: 'text-[#66a8ff]', pill: 'border-[#66a8ff]/25 bg-[#0070f3]/10 text-[#c7ddff]' },
  waiting_on_staff: { label: 'Waiting on TRB', tone: 'text-amber-300', pill: 'border-amber-500/25 bg-amber-500/10 text-amber-200' },
  waiting_on_artist: { label: 'Waiting on You', tone: 'text-emerald-300', pill: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200' },
  waiting_on_store: { label: 'Waiting on Store', tone: 'text-violet-300', pill: 'border-violet-500/25 bg-violet-500/10 text-violet-200' },
  engineering_needed: { label: 'Engineering Needed', tone: 'text-sky-300', pill: 'border-sky-500/25 bg-sky-500/10 text-sky-200' },
  finance_review: { label: 'Finance Review', tone: 'text-emerald-300', pill: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200' },
  trust_review: { label: 'Trust Review', tone: 'text-red-300', pill: 'border-red-500/25 bg-red-500/10 text-red-200' },
  escalated: { label: 'Escalated', tone: 'text-red-300', pill: 'border-red-500/25 bg-red-500/10 text-red-200' },
  resolved: { label: 'Resolved', tone: 'text-emerald-300', pill: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200' },
  closed: { label: 'Closed', tone: 'text-gray-400', pill: 'border-white/10 bg-white/5 text-gray-300' },
  open: { label: 'Open', tone: 'text-[#66a8ff]', pill: 'border-[#66a8ff]/25 bg-[#0070f3]/10 text-[#c7ddff]' },
  waiting_on_admin: { label: 'Waiting on TRB', tone: 'text-amber-300', pill: 'border-amber-500/25 bg-amber-500/10 text-amber-200' },
  waiting_on_user: { label: 'Waiting on You', tone: 'text-emerald-300', pill: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200' },
};

export function getDeskStatus(status) {
  return deskStatuses[status] || deskStatuses.waiting_on_staff;
}

export function getSupportCategory(category) {
  return supportCategoryMap[category] || supportCategoryMap.general;
}
