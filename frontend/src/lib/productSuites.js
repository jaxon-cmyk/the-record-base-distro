import {
  Headphones,
  LifeBuoy,
  ShieldCheck,
  Sparkles,
  Upload,
  Users2,
  Workflow,
} from 'lucide-react';

export const productSuites = [
  {
    key: 'release_operations',
    title: 'Release Operations Suite',
    shortTitle: 'Release Operations',
    body: 'Launch readiness, approvals, campaign assets, and one shared operating view for every release.',
    to: '/features/release-command-center',
    icon: Workflow,
  },
  {
    key: 'marketing',
    title: 'Marketing Suite',
    shortTitle: 'Marketing',
    body: 'Smart links, pre-save, and public campaign surfaces that route fans cleanly and capture intent.',
    to: '/features/smart-links',
    icon: Sparkles,
  },
  {
    key: 'roster',
    title: 'Roster Suite',
    shortTitle: 'Roster',
    body: 'Shared release visibility, team access, and roster operations for labels and managers.',
    to: '/features/team-workflow',
    icon: Users2,
  },
  {
    key: 'branding',
    title: 'Branding Suite',
    shortTitle: 'Branding',
    body: 'Keep the label identity visible across launches instead of looking like a generic distributor.',
    to: '/features/label-branding',
    icon: ShieldCheck,
  },
  {
    key: 'catalog',
    title: 'Catalog Suite',
    shortTitle: 'Catalog',
    body: 'Scale catalog operations with more structure once the roster and release volume grows.',
    to: '/features/bulk-upload',
    icon: Upload,
  },
  {
    key: 'audience',
    title: 'Audience Suite',
    shortTitle: 'Audience',
    body: 'Audience capture, fan follow-up, and release-day retention loops tied to the same workflow.',
    to: '/features/fan-crm',
    icon: Headphones,
  },
  {
    key: 'support',
    title: 'Support Suite',
    shortTitle: 'Support',
    body: 'Support visibility, status clarity, and trust-building operational surfaces for serious launches.',
    to: '/features/support-status',
    icon: LifeBuoy,
  },
];

export function getProductSuite(key) {
  return productSuites.find((suite) => suite.key === key) || null;
}
