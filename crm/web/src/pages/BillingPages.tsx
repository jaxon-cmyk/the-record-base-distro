import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Landmark,
  Link2,
  LoaderCircle,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserRoundCog,
  WalletCards,
} from 'lucide-react';
import { brand, plans } from '../config/brand';
import { crmApi } from '../lib/api';
import type {
  BillingInterval,
  BillingInvoice,
  BillingPlanCode,
  BillingSubscription,
  BillingSummary,
  BillingUsageSummary,
  PlatformBillingMetrics,
  PlatformBillingTransaction,
  PlatformCustomer,
  PlatformUser,
} from '../lib/types';
import { useCRM } from '../state/CRMContext';
import { Button, Modal, PageHeader, Pill } from '../components/UI';

const demoSummary: BillingSummary = {
  organization_id: 'demo-org',
  plan_code: 'pro',
  plan_version: 1,
  organization_status: 'active',
  trial_ends_at: null,
  stripe_configured: true,
  enterprise_sales_url: '/crm/enterprise',
  subscription: {
    id: 'sub_demo',
    plan_code: 'pro',
    plan_version: 1,
    billing_interval: 'monthly',
    status: 'active',
    cancel_at_period_end: false,
    current_period_start: '2026-07-27T00:00:00Z',
    current_period_end: '2026-08-27T00:00:00Z',
    currency: 'usd',
    unit_amount_cents: 24900,
    updated_at: '2026-07-27T00:00:00Z',
  },
  plans: plans.map((plan) => ({
    code: plan.code,
    display_name: plan.name,
    monthly_cents: plan.salesAssisted ? null : plan.monthly * 100,
    annual_cents: plan.salesAssisted ? null : plan.annual * 100,
    checkout_available: !plan.salesAssisted,
    sales_assisted: plan.salesAssisted,
  })),
};

const demoInvoices: BillingInvoice[] = [
  { id: 'in_demo_3', status: 'paid', currency: 'usd', subtotal_cents: 33318, total_cents: 33318, amount_due_cents: 33318, amount_paid_cents: 33318, amount_remaining_cents: 0, created_at: '2026-07-01T12:00:00Z', paid_at: '2026-07-01T12:01:00Z' },
  { id: 'in_demo_2', status: 'paid', currency: 'usd', subtotal_cents: 31842, total_cents: 31842, amount_due_cents: 31842, amount_paid_cents: 31842, amount_remaining_cents: 0, created_at: '2026-06-01T12:00:00Z', paid_at: '2026-06-01T12:01:00Z' },
  { id: 'in_demo_1', status: 'paid', currency: 'usd', subtotal_cents: 30609, total_cents: 30609, amount_due_cents: 30609, amount_paid_cents: 30609, amount_remaining_cents: 0, created_at: '2026-05-01T12:00:00Z', paid_at: '2026-05-01T12:01:00Z' },
];

const demoUsage: BillingUsageSummary = {
  organization_id: 'demo-org',
  period_start: '2026-07-01T00:00:00Z',
  period_end: '2026-08-01T00:00:00Z',
  customer_cost_cents: 8418,
  provider_cost_cents: 7015,
  platform_fee_cents: 1403,
  workspace_count: 3,
};

const demoAdminMetrics: PlatformBillingMetrics = {
  organizations_total: 148,
  subscriptions_total: 132,
  active_subscriptions: 104,
  trialing_subscriptions: 18,
  past_due_subscriptions: 4,
  canceled_subscriptions: 6,
  monthly_recurring_revenue_cents: 2874200,
  annualized_recurring_revenue_cents: 34490400,
  invoice_revenue_cents: 3028100,
  outstanding_cents: 143600,
  currency: 'usd',
};

const demoAdminSubscriptions: BillingSubscription[] = [
  { id: 'sub_1', organization_id: 'org_1', organization_name: 'Northstar Studio', plan_code: 'pro', plan_version: 1, status: 'active', billing_interval: 'monthly', unit_amount_cents: 24900, currency: 'usd', current_period_end: '2026-08-27T00:00:00Z' },
  { id: 'sub_2', organization_id: 'org_2', organization_name: 'Harbor Group', plan_code: 'agency', plan_version: 1, status: 'trialing', billing_interval: 'annual', unit_amount_cents: 449000, currency: 'usd', trial_end: '2026-08-04T00:00:00Z' },
  { id: 'sub_3', organization_id: 'org_3', organization_name: 'Brightpath Labs', plan_code: 'starter', plan_version: 1, status: 'past_due', billing_interval: 'monthly', unit_amount_cents: 7900, currency: 'usd', current_period_end: '2026-07-25T00:00:00Z' },
  { id: 'sub_4', organization_id: 'org_4', organization_name: 'Atlas & Co.', plan_code: 'pro', plan_version: 1, status: 'canceled', billing_interval: 'monthly', unit_amount_cents: 24900, currency: 'usd', canceled_at: '2026-07-21T00:00:00Z' },
];

const demoTransactions: PlatformBillingTransaction[] = [
  { id: 'in_1', organization_id: 'org_1', organization_name: 'Northstar Studio', status: 'paid', currency: 'usd', subtotal_cents: 33318, total_cents: 33318, amount_due_cents: 33318, amount_paid_cents: 33318, amount_remaining_cents: 0, created_at: '2026-07-27T15:20:00Z' },
  { id: 'in_2', organization_id: 'org_2', organization_name: 'Harbor Group', status: 'open', currency: 'usd', subtotal_cents: 449000, total_cents: 449000, amount_due_cents: 449000, amount_paid_cents: 0, amount_remaining_cents: 449000, created_at: '2026-07-27T14:02:00Z' },
];

const demoCustomers: PlatformCustomer[] = [
  { organization_id: 'org_1', organization_name: 'Northstar Studio', organization_slug: 'northstar-studio', organization_status: 'active', plan_code: 'pro', owner_email: 'owner@northstar.example', members_count: 8, workspaces_count: 3, active_contacts: 18420, subscription_status: 'active', stripe_customer_id: 'cus_demo_1', created_at: '2026-04-12T00:00:00Z' },
  { organization_id: 'org_2', organization_name: 'Harbor Group', organization_slug: 'harbor-group', organization_status: 'trialing', plan_code: 'agency', owner_email: 'admin@harbor.example', members_count: 14, workspaces_count: 7, active_contacts: 34700, subscription_status: 'trialing', stripe_customer_id: 'cus_demo_2', created_at: '2026-06-08T00:00:00Z' },
  { organization_id: 'org_3', organization_name: 'Brightpath Labs', organization_slug: 'brightpath-labs', organization_status: 'past_due', plan_code: 'starter', owner_email: 'team@brightpath.example', members_count: 3, workspaces_count: 1, active_contacts: 4210, subscription_status: 'past_due', stripe_customer_id: 'cus_demo_3', created_at: '2026-07-02T00:00:00Z' },
];

const demoUsers: PlatformUser[] = [
  { user_id: 'demo-user', email: 'alex@platform.example', full_name: 'Alex Morgan', is_active: true, is_platform_owner: true, organization_names: ['CRM Platform Operations'], roles: ['organization_owner'], created_at: '2026-03-01T00:00:00Z' },
  { user_id: 'user-1', email: 'owner@northstar.example', full_name: 'Mina Cole', is_active: true, is_platform_owner: false, organization_names: ['Northstar Studio'], roles: ['organization_owner', 'workspace_admin'], created_at: '2026-04-12T00:00:00Z' },
  { user_id: 'user-2', email: 'team@brightpath.example', full_name: 'Jordan Lee', is_active: false, is_platform_owner: false, organization_names: ['Brightpath Labs'], roles: ['organization_owner'], created_at: '2026-07-02T00:00:00Z' },
];

function money(cents = 0, currency = 'usd') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase(), maximumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
}

function shortDate(value?: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value));
}

function titleCase(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function isAllowedStripeHostedUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'stripe.com' || url.hostname.endsWith('.stripe.com'));
  } catch {
    return false;
  }
}

function openHostedStripe(url: string) {
  if (!isAllowedStripeHostedUrl(url)) throw new Error('Stripe returned an invalid hosted billing URL. Nothing was opened.');
  window.location.assign(url);
}

function StatusPill({ status }: { status: string }) {
  const tone = status === 'active' || status === 'paid' ? 'green' : status === 'trialing' ? 'purple' : status === 'past_due' || status === 'open' ? 'amber' : status === 'canceled' || status === 'uncollectible' ? 'rose' : 'neutral';
  return <Pill tone={tone}>{titleCase(status)}</Pill>;
}

function InvoiceRow({ invoice }: { invoice: BillingInvoice }) {
  const documentUrl = [invoice.invoice_pdf_url, invoice.hosted_invoice_url].find((url) => url && isAllowedStripeHostedUrl(url));
  return <div className="billing-invoice-row"><span className="invoice-icon"><ReceiptText size={17} /></span><span><strong>{shortDate(invoice.created_at)}</strong><small>{invoice.id}</small></span><strong>{money(invoice.total_cents, invoice.currency)}</strong><StatusPill status={invoice.status} />{documentUrl ? <a className="icon-button" href={documentUrl} target="_blank" rel="noreferrer" aria-label="Open Stripe invoice"><Download size={15} /></a> : <span />}</div>;
}

export function BillingPage() {
  const { organization, membership, mode } = useCRM();
  const [summary, setSummary] = useState<BillingSummary | null>(mode === 'demo' ? demoSummary : null);
  const [invoices, setInvoices] = useState<BillingInvoice[]>(mode === 'demo' ? demoInvoices : []);
  const [usage, setUsage] = useState<BillingUsageSummary | null>(mode === 'demo' ? demoUsage : null);
  const [loading, setLoading] = useState(mode !== 'demo');
  const [action, setAction] = useState('');
  const [error, setError] = useState('');
  const [ledgerWarning, setLedgerWarning] = useState('');
  const [notice, setNotice] = useState('');
  const [interval, setInterval] = useState<BillingInterval>('monthly');
  const canManage = ['organization_owner', 'organization_admin', 'billing_admin'].includes(membership?.role || '');

  useEffect(() => {
    if (mode === 'demo') {
      setSummary(demoSummary); setInvoices(demoInvoices); setUsage(demoUsage); setLoading(false);
      return;
    }
    if (!organization?.id || mode !== 'authenticated') return;
    let active = true;
    setSummary(null); setInvoices([]); setUsage(null);
    setLoading(true); setError(''); setLedgerWarning('');
    Promise.allSettled([
      crmApi.billing.summary(organization.id),
      crmApi.billing.invoices(organization.id),
      crmApi.billing.usage(organization.id),
    ]).then(([summaryResult, invoiceResult, usageResult]) => {
      if (!active) return;
      if (summaryResult.status === 'fulfilled') setSummary(summaryResult.value);
      else setError(summaryResult.reason instanceof Error ? summaryResult.reason.message : 'Billing could not be loaded.');
      if (invoiceResult.status === 'fulfilled') setInvoices(invoiceResult.value.items);
      if (usageResult.status === 'fulfilled') setUsage(usageResult.value);
      if (invoiceResult.status === 'rejected' || usageResult.status === 'rejected') setLedgerWarning('Subscription controls loaded, but part of the invoice or usage ledger is temporarily unavailable.');
      setLoading(false);
    });
    return () => { active = false; };
  }, [mode, organization?.id]);

  async function checkout(planCode: BillingPlanCode) {
    setNotice(''); setError('');
    if (planCode === 'enterprise') return;
    if (mode === 'demo') { setNotice('Checkout is disabled in demo mode. Sign up or log in to open a secure Stripe Checkout session.'); return; }
    if (!organization || !canManage) return;
    setAction(`checkout-${planCode}`);
    try {
      const session = await crmApi.billing.createCheckoutSession(organization.id, { plan_code: planCode, billing_interval: interval });
      openHostedStripe(session.url);
    } catch (checkoutError) {
      setError(checkoutError instanceof Error ? checkoutError.message : 'Secure checkout could not be opened.');
      setAction('');
    }
  }

  async function openPortal() {
    setNotice(''); setError('');
    if (mode === 'demo') { setNotice('The Stripe Customer Portal is disabled in demo mode. In a live account it manages payment methods, invoices, and cancellation.'); return; }
    if (!organization || !canManage) return;
    setAction('portal');
    try {
      const session = await crmApi.billing.createPortalSession(organization.id);
      openHostedStripe(session.url);
    } catch (portalError) {
      setError(portalError instanceof Error ? portalError.message : 'The secure billing portal could not be opened.');
      setAction('');
    }
  }

  const subscription = summary?.subscription;
  const currentPlan = summary?.plans.find((plan) => plan.code === summary.plan_code);
  const planPrice = subscription?.unit_amount_cents ?? (interval === 'annual' ? currentPlan?.annual_cents : currentPlan?.monthly_cents) ?? 0;

  if (loading) return <div className="billing-loading"><LoaderCircle className="spin" size={24} /><strong>Loading secure billing…</strong><span>Checking your organization and Stripe subscription.</span></div>;

  return <div className="billing-page">
    <PageHeader eyebrow="PLANS & USAGE" title="Billing" description="Manage your subscription through Stripe and see every charge in one accountable view." actions={<Pill tone={summary?.stripe_configured ? 'green' : 'amber'}><span className="pulse-dot" /> {mode === 'demo' ? 'Demo billing' : summary?.stripe_configured ? 'Stripe configured' : 'Stripe setup required'}</Pill>} />
    {error && <div className="billing-alert billing-alert--error"><AlertTriangle size={18} /><div><strong>Billing needs attention</strong><span>{error}</span></div></div>}
    {ledgerWarning && <div className="billing-alert"><AlertTriangle size={18} /><div><strong>Partial billing data</strong><span>{ledgerWarning}</span></div></div>}
    {notice && <div className="billing-alert"><Sparkles size={18} /><div><strong>Demo boundary</strong><span>{notice}</span></div></div>}
    {!summary && !error && <div className="billing-alert"><Clock3 size={18} /><div><strong>No billing account yet</strong><span>Choose a plan below when Stripe is configured.</span></div></div>}

    <section className="billing-hero-grid">
      <article className="billing-plan-hero">
        <div className="billing-plan-hero__glow" />
        <header><div><span className="eyebrow">CURRENT SUBSCRIPTION</span><h2>{currentPlan?.display_name || titleCase(summary?.plan_code || 'No plan')}</h2></div><StatusPill status={subscription?.status || summary?.organization_status || 'inactive'} /></header>
        <div className="billing-plan-price"><strong>{currentPlan?.sales_assisted ? 'Custom' : money(planPrice, subscription?.currency)}</strong>{!currentPlan?.sales_assisted && <span>/ {subscription?.billing_interval === 'annual' ? 'year' : 'month'}</span>}</div>
        <p>{subscription?.current_period_end ? `${subscription.cancel_at_period_end ? 'Access ends' : 'Renews'} ${shortDate(subscription.current_period_end)}` : summary?.trial_ends_at ? `Trial ends ${shortDate(summary.trial_ends_at)}` : 'Subscription details appear here after checkout.'}</p>
        <div className="billing-plan-hero__facts"><span><ShieldCheck size={15} /> Hosted by Stripe</span><span><CreditCard size={15} /> Payment details stay off CRM</span><span><RefreshCw size={15} /> Webhook-synced status</span></div>
        <footer><Button onClick={() => void openPortal()} disabled={!canManage || action === 'portal' || !summary?.stripe_configured}>{action === 'portal' ? <><LoaderCircle className="spin" size={15} /> Opening…</> : <>Manage in Stripe <ExternalLink size={15} /></>}</Button>{!canManage && <small>Ask an organization owner or billing admin to make changes.</small>}</footer>
      </article>
      <article className="billing-usage-card panel">
        <header><div><span className="eyebrow">CURRENT PERIOD USAGE</span><h2>{usage ? money(usage.customer_cost_cents) : 'Unavailable'}</h2></div><WalletCards size={23} /></header>
        <p>{usage ? `Across ${usage.workspace_count} workspace${usage.workspace_count === 1 ? '' : 's'} from ${shortDate(usage.period_start)}.` : 'The usage ledger has not returned a current period yet.'}</p>
        <div className="billing-cost-stack"><span style={{ width: `${usage?.customer_cost_cents ? Math.round(((usage.provider_cost_cents || 0) / usage.customer_cost_cents) * 100) : 0}%` }} /></div>
        <dl><div><dt>Provider cost</dt><dd>{usage ? money(usage.provider_cost_cents) : '—'}</dd></div><div><dt>Platform operations</dt><dd>{usage ? money(usage.platform_fee_cents) : '—'}</dd></div><div><dt>Total customer cost</dt><dd>{usage ? money(usage.customer_cost_cents) : '—'}</dd></div></dl>
        <small>Usage is read from the CRM ledger; payment collection and subscription changes are handled by Stripe.</small>
      </article>
    </section>

    <section className="billing-section">
      <header className="billing-section__header"><div><span className="eyebrow">CHANGE PLAN</span><h2>A plan for every operating model</h2><p>Checkout opens on Stripe. Enterprise is a tailored, sales-assisted agreement.</p></div><div className="billing-toggle"><button className={interval === 'monthly' ? 'active' : ''} onClick={() => setInterval('monthly')}>Monthly</button><button className={interval === 'annual' ? 'active' : ''} onClick={() => setInterval('annual')}>Annual <span>Save 2 months</span></button></div></header>
      <div className="billing-plan-picker">{plans.map((plan) => {
        const apiPlan = summary?.plans.find((item) => item.code === plan.code);
        const isCurrent = summary?.plan_code === plan.code;
        const price = interval === 'annual' ? apiPlan?.annual_cents ?? plan.annual * 100 : apiPlan?.monthly_cents ?? plan.monthly * 100;
        return <article key={plan.code} className={`${isCurrent ? 'is-current' : ''} ${plan.salesAssisted ? 'is-enterprise' : ''}`}>
          <header><div><h3>{plan.name}</h3><p>{plan.description}</p></div>{isCurrent && <Pill tone="green">Current</Pill>}</header>
          <div className="billing-picker-price"><strong>{plan.salesAssisted ? 'Custom' : money(price)}</strong>{!plan.salesAssisted && <span>/{interval === 'annual' ? 'year' : 'month'}</span>}</div>
          <ul>{plan.features.map((feature) => <li key={feature}><Check size={14} /> {feature}</li>)}</ul>
          {plan.salesAssisted ? <a className="button button--secondary" href={summary?.enterprise_sales_url || brand.enterpriseSalesUrl}>Talk to enterprise sales <ArrowRight size={15} /></a> : <Button variant={plan.featured ? 'primary' : 'secondary'} onClick={() => void checkout(plan.code)} disabled={!canManage || isCurrent || action.startsWith('checkout') || !summary?.stripe_configured}>{action === `checkout-${plan.code}` ? <><LoaderCircle className="spin" size={14} /> Opening Stripe…</> : isCurrent ? 'Current plan' : `Choose ${plan.name}`}</Button>}
        </article>;
      })}</div>
    </section>

    <section className="panel billing-invoices">
      <header className="panel__header"><div><span className="eyebrow">BILLING HISTORY</span><h2>Invoices</h2></div><Pill tone="neutral">Synced from Stripe</Pill></header>
      {invoices.length ? invoices.map((invoice) => <InvoiceRow invoice={invoice} key={invoice.id} />) : <div className="billing-empty"><FileText size={22} /><div><strong>{ledgerWarning ? 'Invoice history unavailable' : 'No Stripe invoices yet'}</strong><span>{ledgerWarning ? 'Retry after the billing ledger is available.' : 'Your first completed billing cycle will appear here.'}</span></div></div>}
    </section>
  </div>;
}

type AdminView = 'customers' | 'users' | 'subscriptions' | 'trials' | 'past_due' | 'churn' | 'transactions';

export function PlatformBillingGuard({ children }: { children: React.ReactNode }) {
  const { mode, user, workspace } = useCRM();
  if (mode === 'loading') return null;
  if (mode !== 'demo' && !user?.is_platform_owner) return <Navigate to={`/app/${workspace?.slug || 'workspace'}/dashboard`} replace />;
  return children;
}

export function PlatformBillingPage() {
  const { mode, user, workspace } = useCRM();
  const [view, setView] = useState<AdminView>('customers');
  const [metrics, setMetrics] = useState<PlatformBillingMetrics | null>(mode === 'demo' ? demoAdminMetrics : null);
  const [subscriptions, setSubscriptions] = useState<BillingSubscription[]>(mode === 'demo' ? demoAdminSubscriptions : []);
  const [transactions, setTransactions] = useState<PlatformBillingTransaction[]>(mode === 'demo' ? demoTransactions : []);
  const [customers, setCustomers] = useState<PlatformCustomer[]>(mode === 'demo' ? demoCustomers : []);
  const [users, setUsers] = useState<PlatformUser[]>(mode === 'demo' ? demoUsers : []);
  const [customerSearch, setCustomerSearch] = useState('');
  const [adminAction, setAdminAction] = useState<{ type: 'plan'; customer: PlatformCustomer } | { type: 'access'; platformUser: PlatformUser } | null>(null);
  const [adminReason, setAdminReason] = useState('');
  const [adminPlan, setAdminPlan] = useState<BillingPlanCode>('pro');
  const [adminSaving, setAdminSaving] = useState(false);
  const [adminActionError, setAdminActionError] = useState('');
  const [loading, setLoading] = useState(mode !== 'demo');
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [enterpriseOpen, setEnterpriseOpen] = useState(false);
  const [enterpriseSaving, setEnterpriseSaving] = useState(false);
  const [enterpriseError, setEnterpriseError] = useState('');
  const [enterpriseDone, setEnterpriseDone] = useState('');
  const [enterpriseForm, setEnterpriseForm] = useState({ organizationId: '', subscriptionId: '', confirmed: false });

  useEffect(() => {
    if (mode === 'demo') { setMetrics(demoAdminMetrics); setSubscriptions(demoAdminSubscriptions); setTransactions(demoTransactions); setCustomers(demoCustomers); setUsers(demoUsers); setLoading(false); return; }
    if (!user?.is_platform_owner) return;
    let active = true; setLoading(true); setError('');
    Promise.all([crmApi.platformBilling.overview(), crmApi.platformBilling.subscriptions(), crmApi.platformBilling.transactions(), crmApi.platformBilling.customers(), crmApi.platformBilling.users()])
      .then(([overview, subscriptionPage, transactionPage, customerPage, userPage]) => { if (!active) return; setMetrics(overview); setSubscriptions(subscriptionPage.items); setTransactions(transactionPage.items); setCustomers(customerPage.items); setUsers(userPage.items); })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Platform billing could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [mode, user?.is_platform_owner, refreshKey]);

  const visibleSubscriptions = useMemo(() => {
    if (view === 'trials') return subscriptions.filter((item) => item.status === 'trialing');
    if (view === 'past_due') return subscriptions.filter((item) => item.status === 'past_due');
    if (view === 'churn') return subscriptions.filter((item) => item.status === 'canceled');
    return subscriptions;
  }, [subscriptions, view]);
  const churnRate = metrics?.subscriptions_total ? (metrics.canceled_subscriptions / metrics.subscriptions_total) * 100 : 0;
  const visibleCustomers = useMemo(() => {
    const query = customerSearch.trim().toLowerCase();
    if (!query) return customers;
    return customers.filter((customer) => [customer.organization_name, customer.organization_slug, customer.owner_email || '', customer.plan_code].some((value) => value.toLowerCase().includes(query)));
  }, [customers, customerSearch]);
  const visibleUsers = useMemo(() => {
    const query = customerSearch.trim().toLowerCase();
    if (!query) return users;
    return users.filter((platformUser) => [platformUser.full_name, platformUser.email, ...platformUser.organization_names, ...platformUser.roles].some((value) => value.toLowerCase().includes(query)));
  }, [users, customerSearch]);

  function openPlanManager(customer: PlatformCustomer) {
    setAdminPlan(customer.plan_code as BillingPlanCode); setAdminReason(''); setAdminActionError(''); setAdminAction({ type: 'plan', customer });
  }

  function openAccessManager(platformUser: PlatformUser) {
    setAdminReason(''); setAdminActionError(''); setAdminAction({ type: 'access', platformUser });
  }

  async function saveAdminAction(event: React.FormEvent) {
    event.preventDefault();
    if (!adminAction || adminReason.trim().length < 8) { setAdminActionError('Enter an audit reason with at least 8 characters.'); return; }
    if (mode === 'demo') { setAdminActionError('Demo mode is read-only. No customer or user was changed.'); return; }
    setAdminSaving(true); setAdminActionError('');
    try {
      if (adminAction.type === 'plan') {
        const updated = await crmApi.platformBilling.updateOrganizationPlan(adminAction.customer.organization_id, adminPlan, adminReason.trim());
        setCustomers((items) => items.map((item) => item.organization_id === updated.organization_id ? updated : item));
      } else {
        const updated = await crmApi.platformBilling.updateUserStatus(adminAction.platformUser.user_id, !adminAction.platformUser.is_active, adminReason.trim());
        setUsers((items) => items.map((item) => item.user_id === updated.user_id ? updated : item));
      }
      setAdminAction(null);
    } catch (actionError) { setAdminActionError(actionError instanceof Error ? actionError.message : 'The admin action could not be completed.'); }
    finally { setAdminSaving(false); }
  }

  async function linkEnterprise(event: React.FormEvent) {
    event.preventDefault(); setEnterpriseError(''); setEnterpriseDone('');
    if (!enterpriseForm.confirmed) { setEnterpriseError('Confirm that the approved Enterprise subscription already exists in Stripe.'); return; }
    if (!/^sub_[A-Za-z0-9_]+$/.test(enterpriseForm.subscriptionId.trim())) { setEnterpriseError('Enter a valid Stripe subscription ID beginning with sub_.'); return; }
    if (!enterpriseForm.organizationId.trim()) { setEnterpriseError('Enter the exact CRM organization ID.'); return; }
    if (mode === 'demo') { setEnterpriseDone('Demo only: no Stripe subscription or CRM organization was changed.'); return; }
    setEnterpriseSaving(true);
    try {
      const linked = await crmApi.platformBilling.linkEnterpriseSubscription(enterpriseForm.organizationId.trim(), enterpriseForm.subscriptionId.trim());
      setSubscriptions((items) => [linked, ...items.filter((item) => item.id !== linked.id)]);
      setEnterpriseDone(`Enterprise subscription linked to ${linked.organization_name || linked.organization_id}.`);
      setRefreshKey((key) => key + 1);
    } catch (linkError) { setEnterpriseError(linkError instanceof Error ? linkError.message : 'The approved Enterprise subscription could not be linked.'); }
    finally { setEnterpriseSaving(false); }
  }

  return <div className="platform-billing-page">
    <div className="platform-admin-kicker"><Landmark size={15} /><span>PLATFORM OWNER</span><i />This view is isolated from organization billing roles.</div>
    <PageHeader eyebrow="CRM OWNER CONSOLE" title="Platform administration" description="Manage CRM customers, subscription health, recurring revenue, trials, collections, and invoice activity from one protected view." actions={<><Button size="sm" onClick={() => setEnterpriseOpen(true)}><Link2 size={15} /> Link Enterprise</Button><Button variant="secondary" size="sm" onClick={() => setRefreshKey((key) => key + 1)} disabled={loading}><RefreshCw className={loading ? 'spin' : ''} size={15} /> Refresh</Button></>} />
    {mode === 'demo' && <div className="billing-alert"><Sparkles size={18} /><div><strong>Admin demo data</strong><span>This private demo shows the platform-owner experience without exposing a Stripe account.</span></div></div>}
    {error && <div className="billing-alert billing-alert--error"><AlertTriangle size={18} /><div><strong>Revenue data unavailable</strong><span>{error}</span></div></div>}
    <section className="platform-revenue-hero">
      <div><span className="eyebrow">MONTHLY RECURRING REVENUE</span><strong>{money(metrics?.monthly_recurring_revenue_cents, metrics?.currency)}</strong><p><TrendingUp size={15} /> Annualized run rate {money(metrics?.annualized_recurring_revenue_cents, metrics?.currency)}</p></div>
      <div className="platform-revenue-orbit"><span><CircleDollarSign size={28} /></span><i /><i /><i /></div>
      <dl><div><dt>Invoice revenue</dt><dd>{money(metrics?.invoice_revenue_cents, metrics?.currency)}</dd></div><div><dt>Outstanding</dt><dd>{money(metrics?.outstanding_cents, metrics?.currency)}</dd></div><div><dt>Churn</dt><dd>{churnRate.toFixed(1)}%</dd></div></dl>
    </section>
    <section className="platform-billing-metrics">
      <article><span><Building2 size={18} /></span><div><strong>{metrics?.organizations_total ?? '—'}</strong><small>organizations</small></div></article>
      <article><span><CheckCircle2 size={18} /></span><div><strong>{metrics?.active_subscriptions ?? '—'}</strong><small>active subscriptions</small></div></article>
      <article><span><Clock3 size={18} /></span><div><strong>{metrics?.trialing_subscriptions ?? '—'}</strong><small>active trials</small></div></article>
      <article className={(metrics?.past_due_subscriptions || 0) > 0 ? 'needs-attention' : ''}><span><AlertTriangle size={18} /></span><div><strong>{metrics?.past_due_subscriptions ?? '—'}</strong><small>past due</small></div></article>
    </section>

    <section className="panel platform-ledger-panel">
      <header><div className="platform-view-tabs">{([['customers', 'Customers'], ['users', 'Users'], ['subscriptions', 'Subscriptions'], ['trials', 'Trials'], ['past_due', 'Past due'], ['churn', 'Churn'], ['transactions', 'Transactions']] as const).map(([id, label]) => <button key={id} className={view === id ? 'active' : ''} onClick={() => { setView(id); setCustomerSearch(''); }}>{label}{id === 'past_due' && !!metrics?.past_due_subscriptions && <span>{metrics.past_due_subscriptions}</span>}</button>)}</div><Link to={`/app/${workspace?.slug || 'workspace'}/billing`}>Customer billing view <ArrowRight size={14} /></Link></header>
      {(view === 'customers' || view === 'users') && <div className="platform-customer-search"><Search size={15} /><input value={customerSearch} onChange={(event) => setCustomerSearch(event.target.value)} placeholder={view === 'users' ? 'Search name, email, organization, or role' : 'Search organization, owner email, slug, or plan'} aria-label={view === 'users' ? 'Search CRM users' : 'Search CRM customers'} /><span>{view === 'users' ? visibleUsers.length : visibleCustomers.length} {view === 'users' ? 'user' : 'customer'}{(view === 'users' ? visibleUsers.length : visibleCustomers.length) === 1 ? '' : 's'}</span></div>}
      {loading ? <div className="platform-table-loading"><LoaderCircle className="spin" size={20} /> Loading protected admin data…</div> : view === 'customers' ? <div className="data-table-wrap"><table className="platform-billing-table platform-customer-table"><thead><tr><th>Customer</th><th>Owner login</th><th>Plan</th><th>Scale</th><th>Status</th><th>Manage</th></tr></thead><tbody>{visibleCustomers.map((customer) => <tr key={customer.organization_id}><td><span className="organization-cell"><i>{customer.organization_name.slice(0, 1)}</i><span><strong>{customer.organization_name}</strong><small>{customer.organization_slug}</small></span></span></td><td><code>{customer.owner_email || 'No owner found'}</code></td><td><span className="plan-cell"><strong>{titleCase(customer.plan_code)}</strong><small>{customer.active_contacts.toLocaleString()} contacts</small></span></td><td>{customer.workspaces_count} workspace{customer.workspaces_count === 1 ? '' : 's'} · {customer.members_count} member{customer.members_count === 1 ? '' : 's'}</td><td><StatusPill status={customer.subscription_status || customer.organization_status} /></td><td><Button size="sm" variant="secondary" onClick={() => openPlanManager(customer)}>Manage plan</Button></td></tr>)}</tbody></table>{!visibleCustomers.length && <div className="billing-empty"><Search size={22} /><div><strong>No customers found</strong><span>Try a different customer name, email, slug, or plan.</span></div></div>}</div> : view === 'users' ? <div className="data-table-wrap"><table className="platform-billing-table platform-user-table"><thead><tr><th>User</th><th>Organization</th><th>Roles</th><th>Created</th><th>Status</th><th>Manage</th></tr></thead><tbody>{visibleUsers.map((platformUser) => <tr key={platformUser.user_id}><td><span className="organization-cell"><i>{platformUser.full_name.slice(0, 1)}</i><span><strong>{platformUser.full_name}</strong><small>{platformUser.email}</small></span></span></td><td>{platformUser.organization_names.join(', ') || '—'}</td><td>{platformUser.is_platform_owner ? <Pill tone="green">Platform owner</Pill> : platformUser.roles.map(titleCase).join(', ')}</td><td>{shortDate(platformUser.created_at)}</td><td><StatusPill status={platformUser.is_active ? 'active' : 'suspended'} /></td><td>{platformUser.is_platform_owner ? <span className="owner-protected"><ShieldCheck size={14} /> Protected</span> : <Button size="sm" variant="secondary" onClick={() => openAccessManager(platformUser)}>{platformUser.is_active ? 'Suspend' : 'Reactivate'}</Button>}</td></tr>)}</tbody></table></div> : view === 'transactions' ? <div className="data-table-wrap"><table className="platform-billing-table"><thead><tr><th>Organization</th><th>Invoice</th><th>Status</th><th>Created</th><th>Amount</th></tr></thead><tbody>{transactions.map((transaction) => <tr key={transaction.id}><td><span className="organization-cell"><i>{transaction.organization_name.slice(0, 1)}</i><strong>{transaction.organization_name}</strong></span></td><td><code>{transaction.stripe_invoice_id || transaction.id}</code></td><td><StatusPill status={transaction.status} /></td><td>{shortDate(transaction.created_at)}</td><td><strong>{money(transaction.total_cents, transaction.currency)}</strong></td></tr>)}</tbody></table></div> : <div className="data-table-wrap"><table className="platform-billing-table"><thead><tr><th>Organization</th><th>Plan</th><th>Status</th><th>{view === 'trials' ? 'Trial ends' : view === 'churn' ? 'Canceled' : 'Current period'}</th><th>Value</th></tr></thead><tbody>{visibleSubscriptions.map((subscription) => <tr key={subscription.id}><td><span className="organization-cell"><i>{subscription.organization_name?.slice(0, 1) || 'O'}</i><strong>{subscription.organization_name || subscription.organization_id}</strong></span></td><td><span className="plan-cell"><strong>{titleCase(subscription.plan_code)}</strong><small>{titleCase(subscription.billing_interval || 'monthly')}</small></span></td><td><StatusPill status={subscription.status} /></td><td>{shortDate(view === 'trials' ? subscription.trial_end : view === 'churn' ? subscription.canceled_at : subscription.current_period_end)}</td><td><strong>{money(subscription.unit_amount_cents, subscription.currency)}</strong></td></tr>)}</tbody></table>{!visibleSubscriptions.length && <div className="billing-empty"><CheckCircle2 size={22} /><div><strong>No records in this view</strong><span>The Stripe-synced ledger has no matching subscriptions.</span></div></div>}</div>}
    </section>
    <section className="platform-admin-footnote"><ShieldCheck size={19} /><div><strong>Platform-owner authorization is enforced twice.</strong><span>The link is hidden in the client and every admin API request still requires the server-issued platform-owner claim.</span></div><Pill tone="green">Protected</Pill></section>
    {adminAction && <Modal title={adminAction.type === 'plan' ? `Manage ${adminAction.customer.organization_name}` : `${adminAction.platformUser.is_active ? 'Suspend' : 'Reactivate'} ${adminAction.platformUser.full_name}`} description={adminAction.type === 'plan' ? 'Unbilled and trial accounts can be changed here. Active paid subscriptions must be changed in Stripe and synced by a signed webhook.' : 'This changes login access across every organization and is written to each affected audit ledger.'} onClose={() => setAdminAction(null)}><form className="enterprise-link-form" onSubmit={saveAdminAction}>{adminAction.type === 'plan' ? <><label>Plan<select value={adminPlan} onChange={(event) => setAdminPlan(event.target.value as BillingPlanCode)}><option value="starter">Starter</option><option value="pro">Pro</option><option value="agency">Agency</option><option value="enterprise">Enterprise</option></select></label>{adminAction.customer.subscription_status && <div className="billing-alert"><ShieldCheck size={17} /><div><strong>Stripe-managed subscription</strong><span>Paid plan changes are intentionally rejected here until Stripe confirms the billing change.</span></div></div>}</> : <div className="enterprise-link-order"><UserRoundCog size={18} /><strong>{adminAction.platformUser.email}</strong><p>New access state: <b>{adminAction.platformUser.is_active ? 'Suspended' : 'Active'}</b></p></div>}<label>Required audit reason<textarea required minLength={8} maxLength={500} value={adminReason} onChange={(event) => setAdminReason(event.target.value)} placeholder="Explain why this change is authorized" /></label>{adminActionError && <div className="form-error">{adminActionError}</div>}<footer><Button type="button" variant="ghost" onClick={() => setAdminAction(null)}>Cancel</Button><Button type="submit" disabled={adminSaving}>{adminSaving ? <><LoaderCircle className="spin" size={15} /> Saving…</> : adminAction.type === 'plan' ? 'Update plan' : adminAction.platformUser.is_active ? 'Suspend user' : 'Reactivate user'}</Button></footer></form></Modal>}
    {enterpriseOpen && <Modal title="Link approved Enterprise subscription" description="This connects an existing Stripe subscription to one CRM organization. It does not create a Quote, Customer, Price, or Subscription." onClose={() => setEnterpriseOpen(false)}><form className="enterprise-link-form" onSubmit={linkEnterprise}><div className="enterprise-link-order"><strong>Complete in Stripe first</strong><ol><li>Create and approve the Enterprise Quote.</li><li>Create its subscription with the approved Enterprise recurring Price.</li><li>Set subscription metadata <code>organization_id</code> to the exact CRM organization ID.</li><li>Confirm the Stripe customer, USD currency, and recognized status.</li></ol></div><label>CRM organization ID<input required value={enterpriseForm.organizationId} onChange={(event) => setEnterpriseForm({ ...enterpriseForm, organizationId: event.target.value })} placeholder="019f…" /></label><label>Existing Stripe subscription ID<input required value={enterpriseForm.subscriptionId} onChange={(event) => setEnterpriseForm({ ...enterpriseForm, subscriptionId: event.target.value })} placeholder="sub_…" /></label><label className="enterprise-link-confirm"><input type="checkbox" checked={enterpriseForm.confirmed} onChange={(event) => setEnterpriseForm({ ...enterpriseForm, confirmed: event.target.checked })} /><span><strong>I confirm this is the sales-approved Enterprise subscription.</strong><small>The server retrieves Stripe directly and requires the approved product, USD currency, customer, recognized status, and an exact organization_id metadata match. No client-supplied price or plan is trusted.</small></span></label>{enterpriseError && <div className="form-error">{enterpriseError}</div>}{enterpriseDone && <div className="success-banner"><CheckCircle2 size={16} /> {enterpriseDone}</div>}<footer><Button type="button" variant="ghost" onClick={() => setEnterpriseOpen(false)}>Close</Button><Button type="submit" disabled={enterpriseSaving || !enterpriseForm.confirmed}>{enterpriseSaving ? <><LoaderCircle className="spin" size={15} /> Validating in Stripe…</> : 'Validate and link'}</Button></footer></form></Modal>}
  </div>;
}
