export const brand = {
  name: 'CRM',
  wordmark: 'CRM',
  tagline: 'Command your customer journey.',
  description: 'One calm place to win leads, serve customers, and grow your business.',
  supportEmail: 'support@yourcrm.com',
  accent: '#c7ff4a',
} as const;

export const plans = [
  {
    code: 'starter',
    name: 'Starter',
    monthly: 79,
    annual: 790,
    scale: '1 workspace · 3 staff · 10k contacts',
    description: 'A complete customer system for a focused team.',
    features: ['CRM, pipelines, and tasks', 'Unified inbox and calendars', 'AI assistance', '10 published workflows'],
    featured: false,
  },
  {
    code: 'pro',
    name: 'Pro',
    monthly: 249,
    annual: 2490,
    scale: '5 workspaces · 15 staff · 100k contacts',
    description: 'Automation and operations for a growing company.',
    features: ['Everything in Starter', 'Unlimited workflows', 'AI autopilot with guardrails', 'Commerce, reputation, and API'],
    featured: true,
  },
  {
    code: 'agency',
    name: 'Agency',
    monthly: 449,
    annual: 4490,
    scale: 'Unlimited workspaces · 25 staff · 250k contacts',
    description: 'Operate, package, and resell the platform.',
    features: ['Everything in Pro', 'Full white-label resale', 'Versioned client blueprints', 'Usage rebilling and margin views'],
    featured: false,
  },
] as const;
