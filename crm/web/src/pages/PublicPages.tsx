import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  AlertTriangle,
  BadgeCheck,
  Bot,
  Building2,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  CreditCard,
  Eye,
  EyeOff,
  GitBranch,
  Globe2,
  Layers3,
  LockKeyhole,
  Menu,
  MessagesSquare,
  Network,
  Play,
  Quote,
  ShieldCheck,
  Sparkles,
  ServerCog,
  UsersRound,
  WalletCards,
  X,
  Zap,
} from 'lucide-react';
import { brand, planComparison, plans } from '../config/brand';
import { useCRM } from '../state/CRMContext';
import { BrandMark, Button, Pill } from '../components/UI';
import { crmApi, CRMApiError } from '../lib/api';

function PublicNav() {
  const [open, setOpen] = useState(false);
  return (
    <header className="public-nav">
      <div className="public-nav__inner">
        <Link to="/utahpickup" className="public-nav__brand"><BrandMark /></Link>
        <nav className={`public-nav__links ${open ? 'is-open' : ''}`} aria-label="Public navigation">
            <a href="#listings" onClick={() => setOpen(false)}>Listings</a>
            <a href="#how-it-works" onClick={() => setOpen(false)}>How it works</a>
            <a href="#service-area" onClick={() => setOpen(false)}>Service area</a>
            <a href="#contact" onClick={() => setOpen(false)}>Contact</a>
        </nav>
        <div className="public-nav__actions">
          <Link to="/login">Log in</Link>
            <Link className="button button--primary button--sm" to="/signup">Request a pickup</Link>
        </div>
        <button className="public-nav__menu" onClick={() => setOpen((value) => !value)} aria-label="Toggle menu">
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>
    </header>
  );
}

function ProductPreview() {
  return (
    <div className="product-preview" aria-label="CRM workspace preview">
      <div className="preview-sidebar">
        <BrandMark compact />
        {[0, 1, 2, 3, 4, 5].map((item) => <span key={item} className={item === 0 ? 'active' : ''} />)}
      </div>
      <div className="preview-main">
        <div className="preview-topbar"><span /><span /></div>
        <div className="preview-heading">
          <div><small>GOOD MORNING, ALEX</small><strong>Your command center</strong></div>
          <span>+ Add contact</span>
        </div>
        <div className="preview-metrics">
          <article><small>PIPELINE</small><strong>$148.2k</strong><em>↑ 18.4%</em></article>
          <article><small>NEW LEADS</small><strong>184</strong><em>↑ 24 this week</em></article>
          <article><small>WIN RATE</small><strong>31.8%</strong><em>↑ 4.2%</em></article>
        </div>
        <div className="preview-grid">
          <article className="preview-chart">
            <div><small>REVENUE MOMENTUM</small><strong>$92,480</strong></div>
            <div className="chart-bars">
              {[28, 40, 34, 58, 51, 72, 66, 88, 78, 95, 90, 100].map((height, index) => (
                <span key={index} style={{ height: `${height}%` }} />
              ))}
            </div>
          </article>
          <article className="preview-focus">
            <small>AI PRIORITY</small>
            <div className="preview-focus__icon"><Sparkles size={18} /></div>
            <strong>3 leads are ready for a human touch.</strong>
            <p>CRM found buying signals across recent conversations.</p>
            <span>Review now <ArrowRight size={13} /></span>
          </article>
        </div>
      </div>
      <div className="preview-float preview-float--one">
        <span><CircleCheck size={16} /></span>
        <div><small>AUTOMATION COMPLETE</small><strong>Lead qualified & routed</strong></div>
      </div>
      <div className="preview-float preview-float--two">
        <span><MessagesSquare size={16} /></span>
        <div><small>NEW REPLY</small><strong>“Thursday at 2 works.”</strong></div>
      </div>
    </div>
  );
}

export function LandingPage() {
  const [annual, setAnnual] = useState(false);
  const { enterDemo } = useCRM();
  const navigate = useNavigate();
  const openDemo = () => {
    enterDemo();
    navigate('/app/demo/dashboard');
  };

  return (
    <div className="public-site">
      <PublicNav />
      <main>
        <section className="hero">
          <div className="hero__glow" />
          <div className="hero__content">
            <Pill tone="lime"><Sparkles size={13} /> Utah furniture &amp; mattress shop</Pill>
            <h1>Good furniture.<br /><span>Ready for its next home.</span></h1>
            <p>{brand.description} Browse what is available, reserve your favorite piece, and choose pickup or delivery when you are ready.</p>
            <div className="hero__actions">
              <a className="button button--primary" href="#listings">Browse available pieces <ArrowRight size={17} /></a>
              <button className="button button--secondary" onClick={openDemo}><Play size={16} fill="currentColor" /> Open business CRM</button>
            </div>
            <div className="hero__proof">
              <span><Check size={14} /> New inventory every week</span>
              <span><Check size={14} /> Pickup or local delivery</span>
              <span><Check size={14} /> Clear, honest pricing</span>
            </div>
            <p className="hero__roadmap-note"><ShieldCheck size={14} /> Core CRM, Stripe billing contracts, and the approval-gated Gemini sales copilot are in external alpha. Broader AI operators, builders, omnichannel delivery, and client operations remain roadmap modules.</p>
          </div>
          <ProductPreview />
        </section>

        <section className="public-section listings-section" id="listings">
          <div className="section-intro"><Pill tone="purple">Available around the Wasatch Front</Pill><h2>Good pieces, ready for a new home.</h2><p>Every listing is cleaned, measured, and labeled with a clear pickup or delivery option.</p></div>
          <div className="listing-grid">
            {[
              ['Cloud gray sectional', 'Sandy', '$420', 'Good condition · seats 5'],
              ['Queen mattress + frame', 'Murray', '$180', 'Clean · 2 years old'],
              ['Walnut 6-drawer dresser', 'Layton', '$145', 'Solid wood · ready today'],
            ].map(([name, city, price, detail]) => <article className="listing-card" key={name}><div className="listing-card__image"><span>H&amp;H</span><Pill tone="green">Available</Pill></div><div className="listing-card__body"><div><h3>{name}</h3><span>{city} · {detail}</span></div><strong>{price}</strong><button className="button button--secondary button--sm">Ask about it <ArrowRight size={14} /></button></div></article>)}
          </div>
          <div className="listings-cta"><span><CircleCheck size={16} /> See something you like? We can hold it while we confirm pickup or local delivery.</span><a className="button button--primary button--sm" href="#contact">Ask about an item <ArrowRight size={14} /></a></div>
        </section>

        <section className="logo-strip" aria-label="Designed for ambitious service businesses">
          <span>PROUDLY SERVING NORTHERN UTAH</span>
          <div><strong>SALT LAKE CITY</strong><strong>OGDEN</strong><strong>LAYTON</strong><strong>MURRAY</strong><strong>PROVO</strong></div>
        </section>

        <section className="public-section" id="platform">
          <div className="section-intro">
            <Pill tone="purple">One connected platform</Pill>
            <h2>Every relationship, every workflow,<br />one source of truth.</h2>
            <p>Stop stitching together point solutions. CRM knows the full customer story and helps your team act on it.</p>
          </div>
          <div className="feature-bento">
            <article className="feature-card feature-card--large feature-card--dark">
              <span className="feature-card__icon"><Bot size={21} /></span>
              <div>
                <span className="eyebrow">GEMINI SALES COPILOT · EXTERNAL ALPHA</span>
                <h3>AI that works with your team—not around it.</h3>
                <p>Analyze leads and prepare consent-aware drafts with workspace policies, evidence, budgets, audit history, and human approval.</p>
              </div>
              <div className="ai-mode-card">
                <div><span className="pulse-dot" /><strong>Draft mode</strong><small>Human approval required</small></div>
                <div className="ai-task"><Sparkles size={15} /><span>Reply drafted for Maya Chen</span><button>Review</button></div>
                <div className="ai-task"><Sparkles size={15} /><span>Opportunity score updated to 82</span><CircleCheck size={15} /></div>
              </div>
            </article>
            <article className="feature-card feature-card--mint">
              <span className="feature-card__icon"><MessagesSquare size={21} /></span>
              <span className="eyebrow">ONE INBOX · SANDBOX NOW</span>
              <h3>Every conversation stays connected.</h3>
              <p>Email, text, voice, chat, and social—all on one customer timeline.</p>
              <div className="channel-row"><span>SMS</span><span>Email</span><span>WhatsApp</span><span>Voice</span></div>
            </article>
            <article className="feature-card">
              <span className="feature-card__icon"><GitBranch size={21} /></span>
              <span className="eyebrow">SAFE AUTOMATION · BASIC ALPHA</span>
              <h3>Test before anything goes live.</h3>
              <p>Simulate timing, branches, side effects, and cost. Canary, pause, replay, or roll back with confidence.</p>
              <div className="workflow-mini"><span>New lead</span><i /><span>AI qualify</span><i /><span>Human approve</span></div>
            </article>
            <article className="feature-card">
              <span className="feature-card__icon"><Network size={21} /></span>
              <span className="eyebrow">UNIVERSAL RECORDS · ROADMAP</span>
              <h3>Your business model, not ours.</h3>
              <p>Connect people, companies, projects, properties, subscriptions, or any object you invent.</p>
              <div className="object-network"><span>Contact</span><i /><span>Project</span><i /><span>Invoice</span></div>
            </article>
            <article className="feature-card feature-card--large feature-card--sand">
              <div>
                <span className="feature-card__icon"><Layers3 size={21} /></span>
                <span className="eyebrow">CLIENT OPERATIONS · ROADMAP</span>
                <h3>Close the deal, then deliver the promise.</h3>
                <p>Projects, tickets, files, approvals, invoices, and a polished customer portal live beside the sale.</p>
              </div>
              <div className="project-mini">
                <div><span>Website launch</span><strong>72%</strong></div>
                <div className="project-mini__bar"><span /></div>
                <ul><li><CircleCheck size={14} /> Discovery & strategy</li><li><CircleCheck size={14} /> Content approved</li><li><Clock3 size={14} /> Development</li></ul>
              </div>
            </article>
          </div>
        </section>

        <section className="difference-section" id="why">
          <div className="difference-section__heading">
            <span className="eyebrow">BUILT DIFFERENT ON PURPOSE</span>
            <h2>The power you expect.<br />The control you’ve been missing.</h2>
          </div>
          <div className="difference-grid">
            {[
              { icon: ShieldCheck, number: '01', title: 'No surprise spend', text: 'See every provider cost and markup. Set budgets, anomaly alerts, and hard caps before usage happens.' },
              { icon: GitBranch, number: '02', title: 'No automation anxiety', text: 'Preview every path, run fixture-based tests, publish to a canary group, and roll back instantly.' },
              { icon: Layers3, number: '03', title: 'No migration regret', text: 'Imports and merges retain complete provenance and can be reversed without touching newer work.' },
              { icon: Globe2, number: '04', title: 'No data lock-in', text: 'Open APIs, signed webhooks, and complete exports keep your customer data portable by design.' },
            ].map(({ icon: Icon, ...item }) => (
              <article key={item.number}>
                <span className="difference-number">{item.number}</span>
                <Icon size={24} />
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="quote-section">
          <Quote size={42} />
          <blockquote>“For the first time, our sales team and delivery team are looking at the same customer story. We replaced six tools and got our Fridays back.”</blockquote>
          <div><span className="quote-avatar">MP</span><span><strong>Mina Park</strong><small>COO, Northstar Studio</small></span></div>
        </section>

        <section className="pricing-section public-section" id="pricing">
          <div className="section-intro">
            <Pill tone="lime">Simple, transparent plans</Pill>
            <h2>Start focused. Scale without limits.</h2>
            <p>All plans include a 14-day trial. Provider usage stays itemized, visible, and protected by your budgets.</p>
            <div className="billing-toggle">
              <button className={!annual ? 'active' : ''} onClick={() => setAnnual(false)}>Monthly</button>
              <button className={annual ? 'active' : ''} onClick={() => setAnnual(true)}>Annual <span>Save up to $898</span></button>
            </div>
          </div>
          <div className="pricing-grid">
            {plans.map((plan) => (
              <article className={`pricing-card ${plan.featured ? 'pricing-card--featured' : ''} ${plan.salesAssisted ? 'pricing-card--enterprise' : ''}`} key={plan.code}>
                {plan.featured && <span className="pricing-card__flag">MOST POPULAR</span>}
                <div className="pricing-card__head">
                  <h3>{plan.name}</h3>
                  <p>{plan.description}</p>
                  <div className="price"><strong>{plan.salesAssisted ? 'Custom' : `$${annual ? Math.round(plan.annual / 12) : plan.monthly}`}</strong>{!plan.salesAssisted && <span>/ month</span>}</div>
                  {plan.salesAssisted ? <small>Tailored agreement and rollout</small> : annual && <small>Billed ${plan.annual.toLocaleString()} annually</small>}
                </div>
                <div className="pricing-card__scale">{plan.scale}</div>
                <ul>{plan.features.map((feature) => <li key={feature}><Check size={15} /> {feature}</li>)}</ul>
                <Link className={`button ${plan.featured ? 'button--primary' : 'button--secondary'}`} to={plan.salesAssisted ? '/enterprise' : `/signup?plan=${plan.code}`}>{plan.salesAssisted ? 'Talk to sales' : 'Start free'} <ArrowRight size={16} /></Link>
              </article>
            ))}
          </div>
          <p className="pricing-note">Additional staff: $10/month · Additional active contacts: $10 per 10,000 · Managed provider usage: provider cost + 20%</p>
          <div className="plan-comparison">
            <header><div><span className="eyebrow">PLAN COMPARISON</span><h3>See what changes as you grow.</h3></div><span>Every plan includes secure data export, audit history, and budget controls.</span></header>
            <div className="plan-comparison__scroll"><table><thead><tr><th>Capability</th>{plans.map((plan) => <th key={plan.code}>{plan.name}</th>)}</tr></thead><tbody>{planComparison.map((row) => <tr key={row.feature}><th>{row.feature}</th><td>{row.starter}</td><td>{row.pro}</td><td>{row.agency}</td><td>{row.enterprise}</td></tr>)}</tbody></table></div>
          </div>
        </section>

        <section className="security-section" id="security">
          <div>
            <span className="security-section__mark"><LockKeyhole size={24} /></span>
            <span className="eyebrow">SECURITY IS THE FOUNDATION</span>
            <h2>Your customer data deserves serious boundaries.</h2>
            <p>Every workspace is isolated. Every sensitive action is permissioned. Every AI decision and data change leaves a durable trail.</p>
          </div>
          <div className="security-list">
            {['Tenant-isolated data and storage', 'Fine-grained roles and field access', 'Passkeys, MFA, and session controls', 'Long-lived consent and audit history', 'Encrypted provider credentials', 'Complete export and deletion controls'].map((item) => <span key={item}><ShieldCheck size={17} /> {item}</span>)}
          </div>
        </section>

        <section className="final-cta">
          <div className="final-cta__glow" />
          <Pill tone="lime"><Zap size={13} /> Built for momentum</Pill>
          <h2>Your customers are already talking.<br />Make every conversation count.</h2>
          <p>Bring your pipeline, communications, automations, and delivery into one calm operating system.</p>
          <div><Link className="button button--primary" to="/signup">Start your free trial <ArrowRight size={17} /></Link><button className="button button--dark-ghost" onClick={openDemo}>Explore the demo</button></div>
        </section>
      </main>
      <footer className="public-footer">
        <div><BrandMark /><p>{brand.tagline}</p></div>
        <div><strong>Product</strong><a href="#platform">Platform</a><a href="#pricing">Pricing</a><Link to="/login">Log in</Link></div>
        <div><strong>Company</strong><a href="#why">Why CRM</a><a href="#security">Security</a><a href={brand.enterpriseSalesUrl}>Contact</a></div>
        <div><strong>Legal</strong><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link><Link to="/status">Status</Link></div>
        <small>© {new Date().getFullYear()} CRM. All rights reserved.</small>
      </footer>
    </div>
  );
}

type PublicInfoKind = 'privacy' | 'terms' | 'status';

const publicInfoContent: Record<Exclude<PublicInfoKind, 'status'>, {
  eyebrow: string;
  title: string;
  intro: string;
  sections: Array<{ title: string; body: string }>;
}> = {
  privacy: {
    eyebrow: 'PRIVACY NOTICE',
    title: 'Your customer data stays under your control.',
    intro: 'This launch notice explains the CRM privacy foundation. A jurisdiction-specific legal notice will be versioned here before broad public availability.',
    sections: [
      { title: 'Data we process', body: 'We process account, customer, communication, scheduling, billing, and usage data that you submit or connect to operate the CRM.' },
      { title: 'How it is used', body: 'Data is used to provide requested CRM features, secure the service, support users, reconcile usage, and meet legal obligations. The CRM does not train its own public AI model on workspace data; connected AI providers process authorized prompts under the account and terms you configure.' },
      { title: 'Connected providers', body: 'When you connect a provider, the CRM sends only the data needed for the action you authorize. Provider credentials are encrypted at rest and are never shown again after they are saved.' },
      { title: 'Your controls', body: 'Workspace administrators can disconnect providers, export business records, manage access, and request deletion subject to security, billing, and legal retention requirements.' },
    ],
  },
  terms: {
    eyebrow: 'SERVICE TERMS',
    title: 'Clear rules for a responsible CRM.',
    intro: 'These launch terms describe the operating baseline. Final commercial terms, effective dates, and jurisdiction-specific provisions will be presented for acceptance before paid public use.',
    sections: [
      { title: 'Authorized use', body: 'Use the CRM only for lawful business activity and only communicate with people when you have the consent or other legal basis required for that channel.' },
      { title: 'Account security', body: 'You are responsible for authorized users, connected provider accounts, accurate setup information, and promptly revoking access that is no longer needed.' },
      { title: 'Third-party services', body: 'Google, Stripe, Twilio, Resend, Gemini, and other providers remain governed by their own agreements, approvals, limits, and availability.' },
      { title: 'Preview capabilities', body: 'Features marked preview, setup-only, sandbox, planned, or roadmap are not represented as generally available production services.' },
    ],
  },
};

export function PublicInfoPage({ kind }: { kind: PublicInfoKind }) {
  const [status, setStatus] = useState<'checking' | 'operational' | 'unavailable'>('checking');

  useEffect(() => {
    if (kind !== 'status') return;
    let active = true;
    crmApi.health()
      .then(() => { if (active) setStatus('operational'); })
      .catch(() => { if (active) setStatus('unavailable'); });
    return () => { active = false; };
  }, [kind]);

  const content = kind === 'status' ? null : publicInfoContent[kind];
  return <div className="public-info-site">
    <header className="enterprise-nav"><Link to="/"><BrandMark /></Link><nav><Link to="/">Platform</Link><Link to="/#pricing">Plans</Link><Link to="/login">Log in</Link><Link className="button button--primary button--sm" to="/signup">Start free</Link></nav></header>
    <main className="public-info-main">
      {kind === 'status' ? <>
        <span className="eyebrow">SYSTEM STATUS</span>
        <h1>CRM service health.</h1>
        <p className="public-info-main__intro">This check reads the CRM API readiness endpoint directly. Connected providers also have workspace-level health checks in the integration setup center.</p>
        <section className={`public-status-card public-status-card--${status}`} aria-live="polite">
          <span className="public-status-card__dot" aria-hidden="true" />
          <div><strong>{status === 'checking' ? 'Checking CRM services…' : status === 'operational' ? 'CRM API is operational' : 'CRM API is not currently reachable'}</strong><p>{status === 'operational' ? 'The application API and its required database connection passed readiness checks.' : status === 'unavailable' ? 'Try again shortly. No provider or customer credentials are exposed by this check.' : 'The live readiness result will appear here.'}</p></div>
          <button className="button button--secondary button--sm" onClick={() => window.location.reload()}>Refresh</button>
        </section>
        <section className="public-info-grid"><article><h2>Provider status</h2><p>Google, Stripe, Twilio, Resend, and Gemini health is verified separately for each workspace because provider credentials and approvals are tenant-specific.</p></article><article><h2>Need help?</h2><p>Workspace administrators can open Integrations to view a sanitized health result, reconnect an account, or safely replace a key.</p></article></section>
      </> : <>
        <span className="eyebrow">{content!.eyebrow}</span>
        <h1>{content!.title}</h1>
        <p className="public-info-main__intro">{content!.intro}</p>
        <section className="public-info-grid">{content!.sections.map((section) => <article key={section.title}><h2>{section.title}</h2><p>{section.body}</p></article>)}</section>
      </>}
    </main>
    <footer className="enterprise-footer"><BrandMark /><span>{brand.tagline}</span><Link to="/">Back to CRM</Link></footer>
  </div>;
}

export function EnterprisePage() {
  return <div className="enterprise-site">
    <header className="enterprise-nav"><Link to="/"><BrandMark /></Link><nav><Link to="/">Platform</Link><Link to="/#pricing">Plans</Link><Link to="/login">Log in</Link><a className="button button--primary button--sm" href={brand.enterpriseSalesUrl}>Talk to sales</a></nav></header>
    <main>
      <section className="enterprise-hero">
        <div className="enterprise-hero__glow" />
        <div><Pill tone="lime"><Building2 size={13} /> CRM Enterprise</Pill><h1>Customer operations,<br /><span>built around your organization.</span></h1><p>Enterprise is a sales-assisted roadmap package combining the CRM foundation with tailored governance, migrations, environments, and a dedicated success program as those capabilities reach production readiness.</p><div className="enterprise-hero__actions"><a className="button button--primary" href={brand.enterpriseSalesUrl}>Request a consultation <ArrowRight size={16} /></a><Link className="button button--dark-ghost" to="/">Explore the platform</Link></div><small>No instant checkout. Your agreement, rollout, security requirements, and scale are reviewed together.</small></div>
        <aside><span className="eyebrow">ENTERPRISE CONTROL PLANE</span>{[['Identity', 'SAML SSO · SCIM · custom roles'], ['Infrastructure', 'Dedicated environments · regional controls'], ['Governance', 'Policy inheritance · audit exports'], ['Reliability', 'Contracted SLA · named escalation']].map(([label, value]) => <div key={label}><BadgeCheck size={17} /><span><strong>{label}</strong><small>{value}</small></span></div>)}</aside>
      </section>
      <section className="enterprise-proof"><span>DESIGNED FOR COMPLEX OPERATING MODELS</span><div>{[['SAML + SCIM', 'Centralize identity and lifecycle controls.'], ['Dedicated scale', 'Shape capacity, environments, and recovery targets.'], ['Migration program', 'Plan, validate, reconcile, and roll back.'], ['Success partnership', 'Named technical and operational ownership.']].map(([title, text], index) => <article key={title}><i>0{index + 1}</i><strong>{title}</strong><p>{text}</p></article>)}</div></section>
      <section className="enterprise-capabilities">
        <div><span className="eyebrow">GOVERN WITHOUT SLOWING DOWN</span><h2>A platform your teams can trust—and your operators can control.</h2><p>Enterprise starts with Agency capabilities, then adds the security, deployment, support, and commercial flexibility required by larger organizations.</p></div>
        <div className="enterprise-capability-grid"><article><ShieldCheck size={22} /><h3>Security partnership</h3><p>Security review support, identity lifecycle controls, permission design, audit exports, and incident escalation.</p></article><article><ServerCog size={22} /><h3>Deployment architecture</h3><p>Dedicated environment options, migration rehearsals, capacity planning, recovery objectives, and release coordination.</p></article><article><UsersRound size={22} /><h3>Operating model design</h3><p>Map business units, client workspaces, roles, blueprints, budgets, and reporting into one clear hierarchy.</p></article><article><WalletCards size={22} /><h3>Commercial flexibility</h3><p>Annual agreements, custom scale allowances, rollout schedules, procurement support, and consolidated billing.</p></article></div>
      </section>
      <section className="enterprise-process"><div><span className="eyebrow">A CLEAR PATH TO LAUNCH</span><h2>From requirements to a measured rollout.</h2></div><ol><li><span>1</span><div><strong>Discovery</strong><p>Align on scale, workflows, security, migration, and success criteria.</p></div></li><li><span>2</span><div><strong>Solution design</strong><p>Receive a written architecture, implementation path, agreement, and rollout plan.</p></div></li><li><span>3</span><div><strong>Validation</strong><p>Configure a safe environment, migrate representative data, and run acceptance checks.</p></div></li><li><span>4</span><div><strong>Staged launch</strong><p>Roll out by team or workspace with monitoring, training, and named support.</p></div></li></ol></section>
      <section className="enterprise-cta" id="contact"><Pill tone="lime"><Sparkles size={13} /> Sales-assisted by design</Pill><h2>Let’s design the right CRM rollout.</h2><p>Tell us about your teams, customer volume, required integrations, and timeline. We’ll turn that into a concrete plan.</p>{brand.enterpriseSalesConfigured ? <a className="button button--primary" href={brand.enterpriseSalesUrl}>Contact enterprise sales <ArrowRight size={16} /></a> : <div className="enterprise-contact-unconfigured"><AlertTriangle size={18} /><div><strong>Enterprise contact destination is not configured yet.</strong><span>The platform owner should set <code>VITE_CRM_ENTERPRISE_SALES_URL</code>. No inquiry form is shown because there is no sales-inquiry API to receive it safely.</span></div></div>}</section>
    </main>
    <footer className="enterprise-footer"><BrandMark /><span>{brand.tagline}</span><Link to="/">Back to CRM</Link></footer>
  </div>;
}

type AuthVariant = 'login' | 'signup' | 'reset';

export function AuthPage({ variant }: { variant: AuthVariant }) {
  const { login, signup, enterDemo } = useCRM();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [initialSetup, setInitialSetup] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [form, setForm] = useState({
    fullName: '',
    company: '',
    email: '',
    password: '',
    accepted: false,
  });

  useEffect(() => {
    // React Router reuses this component when moving between login and signup.
    // Never carry a password, error, or first-login credential into the next
    // authentication flow.
    setError('');
    setSent(false);
    setShowPassword(false);
    setInitialSetup(false);
    setNewPassword('');
    setConfirmPassword('');
    setForm((current) => ({ ...current, password: '', accepted: false }));
  }, [variant]);
  const requestedPlan = plans.find((plan) => plan.code === searchParams.get('plan') && !plan.salesAssisted) || plans.find((plan) => plan.code === 'pro')!;

  const copy = {
    login: { eyebrow: 'WELCOME BACK', title: 'Log in to your workspace', description: 'Pick up exactly where your team left off.' },
    signup: { eyebrow: '14-DAY TRIAL', title: 'Build your customer command center', description: 'Secure Stripe checkout. Cancel anytime. Your data stays yours.' },
    reset: { eyebrow: 'ACCOUNT RECOVERY', title: 'Reset your password', description: 'Secure self-service recovery is being activated for CRM accounts.' },
  }[variant];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (initialSetup) {
      if (newPassword !== confirmPassword) {
        setError('The new passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        await crmApi.auth.confirmInitialPasswordSetup(form.password, newPassword);
        const session = await login(form.email, newPassword);
        navigate(session.user.is_platform_owner ? '/admin' : '/app');
      } catch (setupError) {
        setError(setupError instanceof Error ? setupError.message : 'Password setup failed. Request a new one-time credential.');
      } finally {
        setLoading(false);
      }
      return;
    }
    if (variant === 'reset') {
      setSent(false);
      setError('Self-service recovery is not active in this foundation build yet. Ask your workspace owner for help.');
      return;
    }
    if (variant === 'signup' && !form.accepted) {
      setError('Please accept the terms to continue.');
      return;
    }
    setLoading(true);
    try {
      if (variant === 'login') {
        const session = await login(form.email, form.password);
        navigate(session.user.is_platform_owner ? '/admin' : '/app');
      } else {
        await signup({
          email: form.email,
          password: form.password,
          full_name: form.fullName,
          organization_name: form.company,
          workspace_name: form.company,
          plan_code: requestedPlan.code,
        });
        navigate(`/verify-email?email=${encodeURIComponent(form.email)}`);
      }
    } catch (submitError) {
      if (
        variant === 'login'
        && submitError instanceof CRMApiError
        && submitError.status === 428
        && submitError.code === 'initial_password_setup_required'
      ) {
        setInitialSetup(true);
        setError('');
        return;
      }
      setError(submitError instanceof Error ? submitError.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function demo() {
    enterDemo();
    navigate('/app/demo/dashboard');
  }

  return (
    <div className="auth-layout">
      <aside className="auth-story">
        <Link to="/"><BrandMark /></Link>
        <div className="auth-story__content">
          <Pill tone="lime"><Sparkles size={13} /> Customer work, beautifully connected</Pill>
          <h1>More signal.<br /><span>Less busywork.</span></h1>
          <p>Give every person on your team the context and control to create better customer moments.</p>
          <div className="auth-story__proof">
            <div><strong>31.8%</strong><span>average demo win rate</span></div>
            <div><strong>12 hrs</strong><span>saved weekly by automation</span></div>
          </div>
        </div>
        <div className="auth-story__quote"><Quote size={20} /><p>“We replaced the patchwork without losing the way our team actually works.”</p><span>— Mina, Northstar Studio</span></div>
      </aside>
      <main className="auth-panel">
        <div className="auth-panel__mobile-brand"><Link to="/"><BrandMark /></Link></div>
        <div className="auth-card">
          <span className="eyebrow">{initialSetup ? 'FIRST SIGN-IN' : copy.eyebrow}</span>
          <h1>{initialSetup ? 'Create your owner password' : copy.title}</h1>
          <p>{initialSetup ? `The one-time credential for ${form.email} was accepted. Choose the permanent password you will use from now on.` : copy.description}</p>

          {sent ? (
            <div className="auth-success">
              <span><CircleCheck size={26} /></span>
              <h2>Recovery is not connected yet</h2>
              <p>No message was sent. Contact your workspace owner for access while secure account recovery is being configured.</p>
              <Link className="button button--secondary" to="/login">Back to log in</Link>
            </div>
          ) : (
            <form onSubmit={submit} className="auth-form">
              {variant === 'signup' && !initialSetup && (
                <div className="form-row">
                  <label>Full name<input required autoComplete="name" value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} placeholder="Alex Morgan" /></label>
                  <label>Company name<input required autoComplete="organization" value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} placeholder="Northstar Studio" /></label>
                </div>
              )}
              {!initialSetup && <label>Email address<input required type="email" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="you@company.com" /></label>}
              {!initialSetup && variant !== 'reset' && (
                <label>
                  <span className="label-row"><span>Password</span>{variant === 'login' && <Link to="/reset-password">Forgot password?</Link>}</span>
                  <span className="password-field"><input required minLength={variant === 'signup' ? 10 : 1} pattern={variant === 'signup' ? '(?=.*[A-Za-z])(?=.*\\d).{10,}' : undefined} title={variant === 'signup' ? 'Use at least 10 characters with a letter and number.' : undefined} type={showPassword ? 'text' : 'password'} autoComplete={variant === 'login' ? 'current-password' : 'new-password'} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder={variant === 'signup' ? '10+ characters with a letter and number' : 'Your password'} /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span>
                </label>
              )}
              {initialSetup && <>
                <div className="safety-note"><ShieldCheck size={18} /><span><strong>Single-use setup verified.</strong> This step permanently disables the temporary credential.</span></div>
                <label>New password<span className="password-field"><input required minLength={12} pattern="(?=.*[A-Za-z])(?=.*\d).{12,}" title="Use at least 12 characters with a letter and number." type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="12+ characters with a letter and number" /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>
                <label>Confirm new password<input required minLength={12} type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter the new password again" /></label>
              </>}
              {variant === 'signup' && <><div className="signup-plan-summary"><span><strong>{requestedPlan.name} plan</strong><small>${requestedPlan.monthly}/month after the 14-day trial</small></span><Link to="/#pricing">Change plan</Link><p><CreditCard size={14} /> After email verification, a billing admin completes secure Stripe Checkout. A payment method is required to start the trial.</p></div><label className="checkbox-row"><input type="checkbox" checked={form.accepted} onChange={(event) => setForm({ ...form, accepted: event.target.checked })} /><span>I agree to the Terms and Privacy Policy.</span></label></>}
              {error && <div className="form-error">{error}</div>}
              <Button type="submit" disabled={loading}>{loading ? 'Please wait…' : initialSetup ? 'Set password and sign in' : variant === 'login' ? 'Log in' : variant === 'signup' ? 'Create account' : 'Check recovery status'} {!loading && <ArrowRight size={16} />}</Button>
              {initialSetup && <button className="button button--ghost" type="button" onClick={() => { setInitialSetup(false); setNewPassword(''); setConfirmPassword(''); setForm({ ...form, password: '' }); }}>Use a different account</button>}
            </form>
          )}

          {variant !== 'reset' && !initialSetup && (
            <>
              <div className="auth-divider"><span>or</span></div>
              <button className="button button--secondary auth-demo" onClick={demo}><Play size={15} fill="currentColor" /> Explore a sample workspace</button>
            </>
          )}
          {!initialSetup && <p className="auth-switch">{variant === 'login' ? <>New to CRM? <Link to="/signup">Start free</Link></> : variant === 'signup' ? <>Already have an account? <Link to="/login">Log in</Link></> : <>Remembered it? <Link to="/login">Log in</Link></>}</p>}
        </div>
      </main>
    </div>
  );
}

export function OnboardingPage() {
  const { workspace, mode, enterDemo } = useCRM();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [selections, setSelections] = useState({ goal: 'sales', teamSize: '2-5', source: 'csv', pipeline: 'Consultative sales' });
  const steps = ['Business', 'Data', 'Pipeline', 'Ready'];

  const panels = [
    <div className="onboarding-step" key="business">
      <span className="eyebrow">MAKE IT YOURS</span><h1>What should CRM optimize first?</h1><p>We’ll shape your starting workspace around this goal. You can change it anytime.</p>
      <div className="choice-grid">{[
        ['sales', 'Win more business', 'Pipeline, follow-up, forecasting'], ['service', 'Serve customers better', 'Inbox, tickets, client portal'], ['agency', 'Manage client accounts', 'Workspaces, blueprints, rebilling'], ['all', 'Connect everything', 'A balanced operating system'],
      ].map(([value, title, text]) => <button key={value} className={selections.goal === value ? 'selected' : ''} onClick={() => setSelections({ ...selections, goal: value })}><span>{selections.goal === value ? <CircleCheck size={19} /> : <ChevronRight size={19} />}</span><strong>{title}</strong><small>{text}</small></button>)}</div>
      <label className="onboarding-field">How many people are on your team?<select value={selections.teamSize} onChange={(event) => setSelections({ ...selections, teamSize: event.target.value })}><option>Just me</option><option value="2-5">2–5 people</option><option>6–15 people</option><option>16+ people</option></select></label>
    </div>,
    <div className="onboarding-step" key="data">
      <span className="eyebrow">BRING YOUR CONTEXT</span><h1>Where are your contacts today?</h1><p>Choose a starting path. Every import includes a preview, duplicate review, and rollback.</p>
      <div className="choice-grid choice-grid--three">{[
        ['csv', 'Upload a CSV', 'Map columns before importing'], ['ghl', 'Move from HighLevel', 'Guided, resumable migration'], ['later', 'Start with a clean slate', 'Add records when you’re ready'],
      ].map(([value, title, text]) => <button key={value} className={selections.source === value ? 'selected' : ''} onClick={() => setSelections({ ...selections, source: value })}><span>{selections.source === value ? <CircleCheck size={19} /> : <ChevronRight size={19} />}</span><strong>{title}</strong><small>{text}</small></button>)}</div>
      <div className="safety-note"><ShieldCheck size={18} /><span><strong>Nothing imports yet.</strong> You’ll review mappings, duplicates, and unsupported items before committing.</span></div>
    </div>,
    <div className="onboarding-step" key="pipeline">
      <span className="eyebrow">YOUR SALES MOTION</span><h1>Choose a first pipeline.</h1><p>Start with a proven shape, then rename, reorder, or add stages as your process evolves.</p>
      <div className="pipeline-templates">{['Consultative sales', 'Fast inbound', 'Client onboarding'].map((item) => <button key={item} className={selections.pipeline === item ? 'selected' : ''} onClick={() => setSelections({ ...selections, pipeline: item })}><span><strong>{item}</strong><small>{item === 'Consultative sales' ? 'New lead → Qualified → Proposal → Decision → Won' : item === 'Fast inbound' ? 'New → Contacted → Booked → Won' : 'Signed → Kickoff → Delivery → Complete'}</small></span>{selections.pipeline === item && <CircleCheck size={19} />}</button>)}</div>
    </div>,
    <div className="onboarding-step onboarding-step--ready" key="ready">
      <div className="ready-mark"><Sparkles size={30} /></div><span className="eyebrow">WORKSPACE READY</span><h1>Your command center is set.</h1><p>We’ve created a clean starting point. Connect providers when you’re ready—no outbound action can happen without your approval and budget.</p>
      <div className="ready-summary"><span><CircleCheck size={16} /> {selections.pipeline} pipeline</span><span><CircleCheck size={16} /> AI starts in Observe mode</span><span><CircleCheck size={16} /> Provider spend capped at $0</span></div>
    </div>,
  ];

  function finish() {
    if (mode === 'anonymous') enterDemo();
    navigate(`/app/${workspace?.slug || 'demo'}/dashboard`);
  }

  return (
    <div className="onboarding-layout">
      <header><BrandMark /><span>Workspace setup</span><button onClick={finish}>Skip for now</button></header>
      <div className="onboarding-progress">{steps.map((item, index) => <div key={item} className={index <= step ? 'active' : ''}><span>{index < step ? <Check size={14} /> : index + 1}</span><small>{item}</small></div>)}</div>
      <main>{panels[step]}</main>
      <footer><button className="button button--ghost" disabled={step === 0} onClick={() => setStep((current) => current - 1)}>Back</button><button className="button button--primary" onClick={() => step === panels.length - 1 ? finish() : setStep((current) => current + 1)}>{step === panels.length - 1 ? 'Open my workspace' : 'Continue'} <ArrowRight size={16} /></button></footer>
    </div>
  );
}
