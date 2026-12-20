import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity, ArrowRight, BarChart3, Boxes, Check, CheckCircle2, ChevronRight,
  CircleAlert, Code2, CreditCard, FileAudio2, Globe2, Image, KeyRound, Layers3, LogOut, Menu,
  Music2, PencilLine, Plus, RadioTower, Search, Palette, Settings2, ShieldCheck, TrendingUp, UserPlus, Users2, WalletCards, X,
  CalendarDays, Copy, Download, ExternalLink, Eye, FileSpreadsheet, FolderUp, Mail, Megaphone, Send, Upload as UploadIcon,
} from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import * as dg from './api';
import Upload from '../pages/Upload';
import ApiDocs from './ApiDocs';
import { trbUploaderAPI, trbUploaderPaymentsAPI } from './trbUploader';
import './distrogrid.css';
import './tenant-auth.css';

const fallbackPlans = {
  "portal": {
    "starter": {
      "name": "Starter",
      "monthly": 100,
      "annual": 1000,
      "artists": 50,
      "submissions": 2000,
      "staff": 3,
      "portals": 1,
      "features": [
        "branded_portal",
        "custom_domain",
        "artist_self_service",
        "artist_invites",
        "team_roles",
        "release_metadata",
        "label_review",
        "automatic_quality_review",
        "delivery_tracking",
        "statements",
        "branded_email",
        "standard_support",
        "content_id"
      ],
      "highlights": [
        "Branded portal, custom domain and SSL",
        "50 artists and 3 staff seats",
        "Up to 2,000 releases a year",
        "Artist signup and label approvals",
        "Shared TRB release uploader",
        "Delivery tracking and statements",
        "Standard support"
      ]
    },
    "pro": {
      "name": "Pro",
      "monthly": 199,
      "annual": 1990,
      "artists": 250,
      "submissions": 5000,
      "staff": 10,
      "portals": 1,
      "features": [
        "branded_portal",
        "custom_domain",
        "artist_self_service",
        "artist_invites",
        "team_roles",
        "release_metadata",
        "label_review",
        "automatic_quality_review",
        "delivery_tracking",
        "statements",
        "branded_email",
        "standard_support",
        "content_id",
        "catalog_migration",
        "priority_support",
        "catalog_export"
      ],
      "highlights": [
        "Everything in Starter",
        "Catalog CSV exports",
        "Link an existing TRB catalog",
        "Up to 5,000 releases a year",
        "250 artists and 10 staff seats",
        "Priority support"
      ]
    },
    "scale": {
      "name": "Scale",
      "monthly": 399,
      "annual": 3990,
      "artists": 1000,
      "submissions": 10000,
      "staff": null,
      "portals": 1,
      "features": [
        "branded_portal",
        "custom_domain",
        "artist_self_service",
        "artist_invites",
        "team_roles",
        "release_metadata",
        "label_review",
        "automatic_quality_review",
        "delivery_tracking",
        "statements",
        "branded_email",
        "standard_support",
        "content_id",
        "catalog_migration",
        "priority_support",
        "catalog_export",
        "audit_trail"
      ],
      "highlights": [
        "Everything in Pro",
        "Tenant activity audit dashboard",
        "Unlimited staff seats",
        "1,000 artists and 10,000 submissions/year",
        "Priority support"
      ]
    },
    "enterprise": {
      "name": "Enterprise",
      "monthly": null,
      "annual": null,
      "artists": null,
      "submissions": null,
      "staff": null,
      "portals": null,
      "features": [
        "branded_portal",
        "custom_domain",
        "artist_self_service",
        "artist_invites",
        "team_roles",
        "release_metadata",
        "label_review",
        "automatic_quality_review",
        "delivery_tracking",
        "statements",
        "branded_email",
        "standard_support",
        "content_id",
        "catalog_migration",
        "priority_support",
        "catalog_export",
        "audit_trail",
        "custom_sla",
        "dedicated_onboarding"
      ],
      "highlights": [
        "Everything in Scale",
        "Custom capacity and portal arrangements",
        "Dedicated onboarding",
        "Custom SLA scoped before activation"
      ]
    }
  },
  "api": {
    "launch": {
      "name": "Launch API",
      "monthly": 149,
      "annual": 1490,
      "requests": 25000,
      "submissions": 500,
      "labels": 2,
      "keys": 3,
      "webhooks": 5,
      "rpm": 60,
      "retention_days": null,
      "features": [
        "test_live_environments",
        "release_api",
        "asset_api",
        "metadata_api",
        "submission_api",
        "delivery_reads",
        "catalog_reads",
        "royalty_reads",
        "signed_webhooks"
      ],
      "highlights": [
        "Core release, upload and delivery APIs",
        "Test/live keys and signed webhooks",
        "Catalog, royalty and aggregate analytics reads",
        "3 API keys and 5 webhook endpoints",
        "60 requests/minute"
      ]
    },
    "growth": {
      "name": "Growth API",
      "monthly": 399,
      "annual": 3990,
      "requests": 250000,
      "submissions": 5000,
      "labels": 10,
      "keys": 10,
      "webhooks": 15,
      "rpm": 300,
      "retention_days": null,
      "features": [
        "test_live_environments",
        "release_api",
        "asset_api",
        "metadata_api",
        "submission_api",
        "delivery_reads",
        "catalog_reads",
        "royalty_reads",
        "signed_webhooks",
        "priority_support",
        "release_analytics",
        "catalog_export"
      ],
      "highlights": [
        "Everything in Launch",
        "Per-release stream and revenue reporting",
        "Catalog CSV export API",
        "10 keys and 15 webhook endpoints",
        "300 requests/minute",
        "Priority support"
      ]
    },
    "scale": {
      "name": "Scale API",
      "monthly": 899,
      "annual": 8990,
      "requests": 1000000,
      "submissions": 25000,
      "labels": 25,
      "keys": 25,
      "webhooks": 50,
      "rpm": 1000,
      "retention_days": null,
      "features": [
        "test_live_environments",
        "release_api",
        "asset_api",
        "metadata_api",
        "submission_api",
        "delivery_reads",
        "catalog_reads",
        "royalty_reads",
        "signed_webhooks",
        "priority_support",
        "release_analytics",
        "catalog_export",
        "technical_contact",
        "usage_diagnostics"
      ],
      "highlights": [
        "Everything in Growth",
        "Monthly usage and capacity diagnostics API",
        "25 keys and 50 webhook endpoints",
        "1,000 requests/minute",
        "Named technical contact"
      ]
    },
    "enterprise": {
      "name": "Enterprise API",
      "monthly": null,
      "annual": null,
      "requests": null,
      "submissions": null,
      "labels": null,
      "keys": null,
      "webhooks": null,
      "rpm": null,
      "retention_days": null,
      "features": [
        "test_live_environments",
        "release_api",
        "asset_api",
        "metadata_api",
        "submission_api",
        "delivery_reads",
        "catalog_reads",
        "royalty_reads",
        "signed_webhooks",
        "priority_support",
        "release_analytics",
        "catalog_export",
        "technical_contact",
        "usage_diagnostics",
        "custom_sla",
        "dedicated_onboarding"
      ],
      "highlights": [
        "Everything in Scale",
        "Custom throughput and capacity",
        "Dedicated integration onboarding",
        "Custom SLA scoped before activation"
      ]
    }
  }
};

const planFeatureLabels = {
  catalog_export:'Catalog CSV exports', catalog_migration:'Link an existing TRB catalog', content_id:'Content ID requests subject to rights approval', audit_trail:'Tenant activity audit dashboard', release_analytics:'Per-release stream and revenue reporting', usage_diagnostics:'API usage and capacity diagnostics', statements:'Royalty statements', branded_email:'Branded transactional email', standard_support:'Standard support', priority_support:'Priority support', technical_contact:'Named technical contact', dedicated_onboarding:'Dedicated onboarding', custom_sla:'Custom SLA scoped before activation',
  branded_portal:'White-label portal and tenant branding', custom_domain:'Custom domain and managed SSL', artist_self_service:'Artist sign-in and self-service release drafts', artist_invites:'Artist invitations and roster management', team_roles:'Staff invitations, roles, and permissions', release_metadata:'Sectioned metadata editing and validation', label_review:'Label approval before quality review', automatic_quality_review:'Automated quality checks with Staff Queue approval', delivery_tracking:'Store-level delivery status and exceptions',
  test_live_environments:'Separate test and live environments', release_api:'Release creation and reads', asset_api:'Artwork and audio asset APIs', metadata_api:'Validated metadata operations', submission_api:'Release submission and status', delivery_reads:'Delivery and store-status reads', catalog_reads:'Tenant catalog reads', royalty_reads:'Royalty statement reads', signed_webhooks:'HMAC-signed webhooks',
};

const comparisonRows = {
  portal: [['CAPACITY','Active artists','artists'],['','Release submissions / year','submissions'],['','Staff accounts','staff'],['','Branded portals','portals']],
  api: [['CAPACITY','Requests / month','requests'],['','Release submissions / year','submissions'],['','API keys','keys'],['','Webhook endpoints','webhooks'],['','Requests / minute','rpm']],
};
const comparisonFeatures = {
  portal: ['branded_portal','custom_domain','artist_self_service','team_roles','label_review','automatic_quality_review','delivery_tracking','statements','content_id','catalog_migration','catalog_export','audit_trail','standard_support','priority_support','dedicated_onboarding','custom_sla'],
  api: ['test_live_environments','release_api','asset_api','submission_api','delivery_reads','catalog_reads','royalty_reads','signed_webhooks','release_analytics','catalog_export','usage_diagnostics','priority_support','technical_contact','dedicated_onboarding','custom_sla'],
};
function planComparisonRows(product, plans, keys) {
  return [...comparisonRows[product].map(([group,label,field])=>[group,label,...keys.map(key=>{
    const value=plans[key]?.[field];return value==null?(field==='staff'?'Unlimited':'Custom'):value.toLocaleString();
  })]),...comparisonFeatures[product].map((feature,index)=>[index===0?'FEATURE ACCESS':'',planFeatureLabels[feature],...keys.map(key=>{
    const features=plans[key]?.features||[];
    if(feature==='standard_support'&&features.includes('priority_support'))return 'Priority';
    return features.includes(feature)?'yes':'no';
  })]),...(product==='portal'?[['','DistroGrid API access',...keys.map(()=>'Separate plan')]]:[])];
}

const tenantPermissionOptions = [
  ['releases:view','View releases'], ['releases:create','Create and edit releases'],
  ['releases:approve','Approve label submissions'], ['artists:manage','Manage artist identities'],
  ['team:manage','Invite users and set access'], ['branding:manage','Manage white-label branding'],
  ['api:manage','Create and revoke API keys'], ['billing:view','View subscription billing'],
  ['royalties:view','View statements and royalties'], ['emails:send','Send operational portal email'],
];
const rolePermissionDefaults = {
  owner: tenantPermissionOptions.map(([key])=>key).filter(key=>key!=='releases:create'), admin: tenantPermissionOptions.map(([key])=>key).filter(key=>key!=='releases:create'),
  staff: ['releases:view','releases:approve','artists:manage'],
  reviewer: ['releases:view','releases:approve'], finance: ['releases:view','billing:view','royalties:view'],
  support: ['releases:view'], artist: ['releases:view','releases:create','artists:manage'],
  label_client: ['releases:view','releases:create','artists:manage'],
};
const userPermissions = user => new Set(user?.permissions || rolePermissionDefaults[user?.role] || []);
const tenantCan = (user, permission) => user?.role === 'owner' || userPermissions(user).has(permission);
const isArtistAccount = user => ['artist','label_client'].includes(user?.role);
const canCreateRelease = user => isArtistAccount(user) && tenantCan(user,'releases:create');

const PortalBrandContext = createContext(null);
const usePortalBrand = () => useContext(PortalBrandContext);

function Brand({ compact = false }) {
  const portal = usePortalBrand();
  const name = portal?.branding?.brand_name || portal?.company_name || 'DistroGrid';
  const logo = portal?.branding?.logo_url;
  return <Link className="dg-brand" to={portal ? "/login" : "/"}>{logo ? <img className="dg-brand-logo" src={logo} alt="" /> : <span className="dg-mark"><span /></span>}{!compact && <span>{name === 'DistroGrid' ? <>Distro<span>Grid</span></> : name}</span>}</Link>;
}

function PublicNav() {
  const portal = usePortalBrand();
  const [open, setOpen] = useState(false);
  if (portal) return null;
  return <header className="dg-public-nav"><Brand /><button className="dg-menu" onClick={() => setOpen(!open)}><Menu /></button><nav className={open ? 'open' : ''}>
    <a href="/#platform">Platform</a><Link to="/pricing">Pricing</Link><Link to="/developers">Developers</Link><Link to="/docs">API docs</Link><a href="https://status.therecordbase.com">Status</a>
    <Link to="/demo">Demo account</Link><Link className="dg-link-button" to="/signin">Sign in</Link><Link className="dg-button small" to="/apply">Apply for access <ArrowRight size={15} /></Link>
  </nav></header>;
}

function PublicFooter() {
  return <footer className="dg-footer"><Brand /><span>© 2026 The Record Base. DistroGrid is a TRB platform.</span><div><Link to="/pricing">Pricing</Link><Link to="/developers">API</Link><Link to="/docs">API docs</Link><a href="https://therecordbase.com/contact">Contact</a><a href="https://therecordbase.com/terms">Terms</a><a href="https://therecordbase.com/privacy">Privacy</a><a href="https://status.therecordbase.com">Status</a></div></footer>;
}

function HeroVisual() {
  const nav = useNavigate();
  const steps = ['Artist draft', 'Label review', 'Quality checks', 'Delivery'];
  return <div className="dg-hero-visual"><div className="dg-window-bar"><i /><i /><i /><span>release-control / horizon-ep</span></div>
    <div className="dg-release-head"><div className="dg-cover">HG</div><div><small>RELEASE OPS</small><h3>Horizon / Glass</h3><p>4 tracks · Worldwide · Oct 18</p></div><b className="dg-pill green">Ready for review</b></div>
    <div className="dg-progress">{steps.map((step, i) => <div key={step} className={i < 3 ? 'done' : ''}><span>{i < 2 ? <Check size={13} /> : i + 1}</span><small>{step}</small></div>)}</div>
    <div className="dg-signal-grid"><div><ShieldCheck /><span><b>Rights checks</b><small>8 of 8 passed</small></span></div><div><FileAudio2 /><span><b>Audio preflight</b><small>Delivery ready</small></span></div><div><Image /><span><b>Artwork check</b><small>3000 × 3000 · passed</small></span></div><div><RadioTower /><span><b>Store readiness</b><small>42 destinations</small></span></div></div>
    <div className="dg-event"><i /><span><b>Quality checks are complete</b><small>Release is ready for staff review.</small></span><button type="button" onClick={() => nav('/demo/releases')}>Explore demo</button></div>
  </div>;
}

function Landing() {
  return <div className="dg-site"><PublicNav /><main>
    <section className="dg-hero"><div className="dg-hero-copy"><div className="dg-eyebrow"><i /> Music distribution infrastructure</div><h1>Run your distribution business <span>from one system.</span></h1><p>A branded workspace for your artists and team, connected to automated quality checks, delivery, catalog, and royalty operations.</p><div className="dg-actions"><Link className="dg-button" to="/apply">Request access <ArrowRight size={17} /></Link><Link className="dg-secondary" to="/developers"><Code2 size={17} /> View the API</Link></div><div className="dg-proof"><span><CheckCircle2 /> Your brand</span><span><CheckCircle2 /> Your catalog</span><span><CheckCircle2 /> Your operations</span></div></div><HeroVisual /></section>
    <section className="dg-trust"><span>Connected to the label operating system</span><div><b>Metadata</b><b>Moderation</b><b>Delivery</b><b>Statements</b><b>Webhooks</b></div></section>
    <section id="platform" className="dg-section"><div className="dg-section-heading"><small>PORTAL + API</small><h2>Choose how your team works.</h2><p>Use the DistroGrid workspace, build your own product, or combine both on one catalog.</p></div><div className="dg-product-grid"><article><div className="dg-icon violet"><Layers3 /></div><small>WHITE-LABEL PORTAL</small><h3>Launch your portal.</h3><p>Give artists and label teams a responsive, fully branded release workflow with tenant review, metadata editing, statements, and delivery visibility.</p><ul><li><Check /> Custom domain, email, and statements</li><li><Check /> Artist invitations and team roles</li><li><Check /> Label approval before quality review</li><li><Check /> Store-level delivery status</li></ul><Link to="/pricing">Portal pricing <ChevronRight /></Link></article><article><div className="dg-icon mint"><Code2 /></div><small>DISTROGRID API</small><h3>Build on the API.</h3><p>Connect your product to versioned release, asset, moderation, delivery, catalog, and royalty endpoints.</p><div className="dg-code"><span>POST /api/v1/releases</span><pre>{`{\n  "title": "Horizon",\n  "primary_artists": ["Glass"],\n  "territories": ["worldwide"]\n}`}</pre></div><Link to="/developers">Developer overview <ChevronRight /></Link></article></div></section>
    <section className="dg-section dg-audience"><div className="dg-audience-layout"><div className="dg-audience-feature"><small>THE RECORD BASE / DISTROGRID</small><h2>Every handoff stays in view.</h2><p>Give artists a place to create, your team a place to decide, and TRB staff the context to review what comes next.</p><div className="dg-audience-path" aria-label="Release path"><span>ARTIST</span><i/><span>YOUR TEAM</span><i/><span>TRB STAFF</span><i/><span>DELIVERY</span></div></div><div className="dg-audience-roles"><div className="dg-audience-intro"><small>FITS THE WAY YOU WORK</small><p>Use the workspace, connect through the API, or bring both around one catalog.</p></div>{[
      ['01','Distribution teams','Bring artist intake, internal review, delivery updates, and statements together under your own portal.','PORTAL + OPERATIONS'],
      ['02','Label teams','Invite your roster to prepare releases, request changes, and send approved work into TRB staff review.','ROSTER + REVIEW'],
      ['03','Product teams','Connect your own interface with scoped API keys, test mode, and signed events as releases move through review.','API + EVENTS'],
    ].map(([number,title,copy,eyebrow])=><article key={number}><span className="dg-audience-number">{number}</span><div><small>{eyebrow}</small><h3>{title}</h3><p>{copy}</p></div></article>)}</div></div></section>
    <section className="dg-capability-band"><div className="dg-section"><div className="dg-section-heading"><small>THE OPERATING SYSTEM</small><h2>Everything around the release.</h2><p>The tools your artists need, the controls your team needs, and the quality workflow that moves approved catalog forward.</p></div><div className="dg-capability-grid">{[
      [Music2,'Catalog and metadata','Sectioned release editing, artist identities, track metadata, identifiers, territories, and validation before submission.',['Validated fields','Asset readiness','Revision history']],
      [ShieldCheck,'Quality and review','Tenant approval comes first. Eligible releases move through quality checks automatically; exceptions stay visible to staff.',['Approval queue','Evidence visibility','Needs-fixes loop']],
      [RadioTower,'Delivery operations','Keep provider state, store exceptions, rejection reasons, retries, and the next required action visible to the right team.',['Preflight status','Store-level state','Operational audit trail']],
      [BarChart3,'Royalties and statements','Give approved users access to tenant-scoped statements while financial controls remain authoritative.',['Branded statements','Role-based visibility','Ledger separation']],
      [Activity,'Analytics and exports','Monitor catalog workload and operational health, with deeper analytics and export capability on higher plans.',['Release reporting','Usage visibility','Plan-based exports']],
      [Users2,'Branding and access','Control the domain, visual identity, artist access, staff invitations, roles, and granular permissions from one workspace.',['Custom sign-in','Staff roles','Permission controls']],
    ].map(([Icon,title,copy,tags])=><article key={title}><div className="dg-icon"><Icon/></div><h3>{title}</h3><p>{copy}</p><div>{tags.map(tag=><span key={tag}>{tag}</span>)}</div></article>)}</div></div></section>
    <section className="dg-section dg-white-label"><div><small>WHITE-LABEL EXPERIENCE</small><h2>Your company at every touchpoint.</h2><p>Artists sign in on your domain, work inside your branded portal, receive your emails, and download your statements. DistroGrid stays in the infrastructure layer.</p><ul><li><Globe2/> Custom domain with managed SSL status</li><li><Palette/> Logo, colors, typography, and portal copy</li><li><UserPlus/> Artist invitations and staff access policies</li><li><FileAudio2/> Branded release workflow and statements</li></ul><Link className="dg-button" to="/pricing">Compare portal plans <ArrowRight/></Link></div><div className="dg-brand-preview"><div className="dg-window-bar"><i/><i/><i/><span>portal.yourcompany.com/login</span></div><div className="dg-brand-preview-body"><span className="dg-preview-logo">YOUR COMPANY</span><small>ARTIST PORTAL</small><h3>Welcome back.</h3><label>Email address<span>artist@yourcompany.com</span></label><label>Password<span>••••••••••</span></label><span className="dg-preview-signin" aria-hidden="true">Sign in</span><p>Support and legal links use your tenant settings.</p></div></div></section>
    <section className="dg-section dg-flow"><div className="dg-section-heading"><small>RELEASE OPERATIONS</small><h2>From draft to delivery.</h2></div><div className="dg-flowline">{[['01','Draft','Artists edit validated metadata'],['02','Label review','Your team approves or requests fixes'],['03','Quality checks','Eligible submissions move automatically'],['04','Delivery','Status and exceptions stay visible']].map(([n,t,d])=><div key={n}><b>{n}</b><span><strong>{t}</strong><small>{d}</small></span></div>)}</div></section>
    <section className="dg-section dg-faq"><div className="dg-section-heading"><small>COMMON QUESTIONS</small><h2>Know the workflow before you apply.</h2><p>Explore the demo, review the plans, and read the API documentation without signing in.</p></div><div className="dg-faq-list">{[
      ['Do the portal and API use the same plan?', 'Portal and API subscriptions are selected separately. You can use either product or combine both around one catalog.'],
      ['Can artists sign in on our domain?', 'Yes. Connect a custom subdomain, verify its DNS record, and use the managed HTTPS portal for your artists and staff.'],
      ['Who approves a release?', 'Your team reviews artist submissions first. Approved releases then move through quality checks and TRB staff review before delivery.'],
      ['Can we explore DistroGrid before applying?', 'Yes. The demo shows representative portal data, and the API documentation is public. API plans include a test environment after activation.'],
    ].map(([question,answer])=><details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div><div className="dg-actions"><Link className="dg-secondary" to="/demo">Explore demo</Link><a className="dg-secondary" href="https://therecordbase.com/contact">Contact the team</a></div></section>
  </main><PublicFooter /></div>;
}

function Pricing() {
  const [plans, setPlans] = useState(fallbackPlans); const [annual, setAnnual] = useState(false); const [product, setProduct] = useState('portal');
  useEffect(() => { dg.getPlans().then(({data}) => { if (data?.portal?.starter && data?.api?.launch) setPlans(data); }).catch(() => {}); }, []);
  const entries = Object.entries(plans[product] || {}).filter(([key]) => key !== 'enterprise');
  const cardFeatures = (key, plan) => plan.highlights || (plan.features || []).map(feature=>planFeatureLabels[feature]||feature);
  const planKeys = product === 'portal' ? ['starter','pro','scale','enterprise'] : ['launch','growth','scale','enterprise'];
  return <div className="dg-site"><PublicNav /><main className="dg-page dg-pricing-page"><div className="dg-section-heading"><small>PLAN-BACKED ACCESS</small><h1>Pricing built for real operations.</h1><p>Every account receives explicit product entitlements and capacity limits. Portal and API access stay separate, so you only pay for what your team uses.</p></div><div className="dg-pricing-switch"><button className={product==='portal'?'active':''} onClick={()=>setProduct('portal')}>White-label portal</button><button className={product==='api'?'active':''} onClick={()=>setProduct('api')}>Build with the API</button></div><label className="dg-annual"><input type="checkbox" checked={annual} onChange={e=>setAnnual(e.target.checked)} /> Annual billing <b>Save up to two months</b></label><div className="dg-price-grid">{entries.map(([key,plan],i)=><article className={i===1?'featured':''} key={key}>{i===1&&<em>MOST POPULAR</em>}<small>{plan.name}</small><div className="dg-price"><b>${annual?plan.annual:plan.monthly}</b><span>/{annual?'year':'month'}</span></div><p>{product==='portal'?`${plan.artists.toLocaleString()} active artists · ${plan.submissions.toLocaleString()} submissions/year`:`${plan.requests.toLocaleString()} requests/month · ${plan.submissions.toLocaleString()} submissions/year · ${plan.rpm.toLocaleString()} requests/minute`}</p><div className="dg-plan-capacity">{product==='portal'?<span><b>{plan.staff||'Unlimited'}</b> staff seats</span>:<><span><b>{plan.keys}</b> API keys</span><span><b>{plan.webhooks}</b> webhook endpoints</span></>}</div><Link className="dg-button" to={`/apply?product=${product}&plan=${key}&billing=${annual?'annual':'monthly'}`}>Apply for {plan.name}</Link><div className="dg-plan-includes"><small>INCLUDED WORKFLOW</small><ul>{cardFeatures(key,plan).map(feature=><li key={feature}><Check /> {feature}</li>)}</ul></div></article>)}</div><div className="dg-enterprise"><div><small>ENTERPRISE</small><h3>{product==='portal'?'Custom capacity or a tailored service model?':'Custom throughput or an integration requirement?'}</h3><p>Tell us what your team needs. Enterprise capacity and any additional services are scoped with your team before activation.</p></div><Link className="dg-secondary" to={`/apply?product=${product}&plan=enterprise&billing=annual`}>Talk to us <ArrowRight /></Link></div><section className="dg-plan-foundation"><div className="dg-section-heading"><small>EVERY ACCOUNT</small><h2>Clear controls from day one.</h2></div><div>{[
    [ShieldCheck,'Plan enforcement','Artist and staff seats, release submissions, API keys, webhooks, and request rates follow the selected plan.'],
    [Users2,'Permissioned teams','Owners choose staff roles and granular permissions while artists remain scoped to their own work.'],
    [Activity,'Operational visibility','Review state, moderation, delivery, and API usage stay visible within the tenant workspace.'],
  ].map(([Icon,title,copy])=><article key={title}><Icon/><h3>{title}</h3><p>{copy}</p></article>)}</div></section><section className="dg-comparison-section"><div className="dg-section-heading"><small>FEATURE COMPARISON</small><h2>See exactly what each plan unlocks.</h2><p>Plan features are returned with each authenticated tenant. Artist, staff, API key, webhook, request, and release submission limits are applied to the account.</p></div><div className="dg-comparison-wrap"><table className="dg-comparison"><thead><tr><th>Feature</th>{planKeys.map((key,index)=><th className={index===1?'popular':''} key={key}>{plans[product]?.[key]?.name || key}{index===1&&<small>Most popular</small>}</th>)}</tr></thead><tbody>{planComparisonRows(product,plans[product]||{},planKeys).map(([group,label,...values])=><tr key={`${group}-${label}`} className={group?'group-start':''}>{<th>{group&&<small>{group}</small>}<span>{label}</span></th>}{values.map((value,valueIndex)=><td key={`${label}-${valueIndex}`} className={valueIndex===1?'popular':''}>{value==='yes'?<CheckCircle2 className="yes" aria-label="Included"/>:value==='no'?<span className="no" aria-label="Not included">—</span>:value}</td>)}</tr>)}</tbody></table></div></section><div className="dg-pricing-cta"><div><small>NOT SURE WHICH FITS?</small><h2>Start with your operating model.</h2><p>Tell us how many artists, releases, staff members, and API clients you expect. We’ll validate the plan before activation.</p></div><Link className="dg-button" to={`/apply?product=${product}`}>Apply for access <ArrowRight/></Link></div></main><PublicFooter /></div>;
}

function Developers() {
  return <div className="dg-site"><PublicNav /><main className="dg-page dg-dev"><div className="dg-section-heading"><small>VERSIONED REST API</small><h1>Ship your experience on reliable music rails.</h1><p>Test safely, submit idempotently, and receive signed moderation and delivery status events.</p><div className="dg-actions"><Link className="dg-button" to="/docs">Read API documentation <ArrowRight size={17}/></Link><a className="dg-secondary" href="https://distrogrid.therecordbase.com/api/v1/openapi.json">OpenAPI JSON</a></div></div><div className="dg-dev-grid"><div className="dg-code large"><span>curl — create a release</span><pre>{`curl https://distrogrid.therecordbase.com/api/v1/releases \\\n  -H "Authorization: Bearer dg_test_••••" \\\n  -H "Idempotency-Key: release_019" \\\n  -H "Content-Type: application/json" \\\n  -d '{"title":"Horizon","primary_artists":["Glass"],"label_name":"Northline"}'`}</pre></div><div className="dg-api-list">{[[KeyRound,'Scoped keys','Explicit read, write, delivery, royalty, and webhook scopes.'],[Activity,'Observable by default','Request IDs, rate-limit headers, and signed status webhooks.'],[ShieldCheck,'Safe retries','Idempotency keys are required for release creation and submission.'],[Boxes,'Stable contracts','Versioned release, asset, submission, delivery, and statement endpoints.']].map(([Icon,t,d])=><div key={t}><Icon/><span><b>{t}</b><p>{d}</p></span></div>)}</div></div></main><PublicFooter /></div>;
}

function Apply() {
  const [searchParams] = useSearchParams();
  const requestedProduct = ['portal', 'api'].includes(searchParams.get('product')) ? searchParams.get('product') : 'portal';
  const requestedPlan = searchParams.get('plan');
  const requestedBilling = searchParams.get('billing') === 'monthly' ? 'monthly' : 'annual';
  const [plans, setPlans] = useState(fallbackPlans);
  const [form,setForm]=useState({
    company_name:'', contact_name:'', email:'', website:'', products:[requestedProduct],
    portal_plan: requestedProduct === 'portal' && ['starter','pro','scale','enterprise'].includes(requestedPlan) ? requestedPlan : 'starter',
    api_plan: requestedProduct === 'api' && ['launch','growth','scale','enterprise'].includes(requestedPlan) ? requestedPlan : null,
    billing_cycle: requestedBilling, expected_artists:0, expected_submissions:0, notes:'',
  });
  const [state,setState]=useState('idle');
  const [error,setError]=useState('');
  useEffect(() => { dg.getPlans().then(({data}) => { if (data?.portal?.starter && data?.api?.launch) setPlans(data); }).catch(() => {}); }, []);
  const toggleProduct = (product) => setForm(current => {
    const selected = current.products.includes(product);
    if (selected && current.products.length === 1) return current;
    return {
      ...current,
      products: selected ? current.products.filter(item => item !== product) : [...current.products, product],
      portal_plan: product === 'portal' ? (selected ? null : current.portal_plan || 'starter') : current.portal_plan,
      api_plan: product === 'api' ? (selected ? null : current.api_plan || 'launch') : current.api_plan,
    };
  });
  const submit=async e=>{e.preventDefault();setState('saving');setError('');try{await dg.apply(form);setState('done')}catch(err){setError(err.response?.data?.detail||'We could not send the application.');setState('error')}};
  const planPrice = (product, key) => {
    const plan = plans?.[product]?.[key];
    if (!plan || plan[form.billing_cycle] == null) return 'Custom pricing';
    return `$${plan[form.billing_cycle].toLocaleString()}/${form.billing_cycle === 'annual' ? 'year' : 'month'}`;
  };
  const planDetail = (product, plan) => product === 'portal'
    ? (plan.artists ? `${plan.artists.toLocaleString()} artists · ${plan.submissions.toLocaleString()} submissions` : 'Custom capacity and SLA')
    : (plan.requests ? `${plan.requests.toLocaleString()} requests/mo · ${plan.submissions.toLocaleString()} submissions` : 'Custom throughput and retention');
  if(state==='done') return <div className="dg-auth dg-apply-page"><div className="dg-auth-panel success"><Brand/><CheckCircle2/><h1>Application received.</h1><p>We have your selected plans and company details. The DistroGrid team will review capacity, verification, and onboarding requirements before activation.</p><Link className="dg-button" to="/">Back to DistroGrid</Link></div></div>;
  return <div className="dg-auth dg-apply-page"><main className="dg-apply-wrap"><header><Brand/><small>GET STARTED</small><h1>Choose your DistroGrid setup.</h1><p>Select the portal, API, or both. We’ll use this information to prepare the right tenant capacity and onboarding path.</p><div><span><CheckCircle2/> Published pricing</span><span><CheckCircle2/> No surprise overages</span><span><CheckCircle2/> Sandbox before launch</span></div></header><form className="dg-apply-form" onSubmit={submit}><section><div className="dg-apply-section-head"><span>01</span><div><h2>Product and plan</h2><p>Portal and API subscriptions are selected separately.</p></div><div className="dg-billing-choice"><button type="button" className={form.billing_cycle==='monthly'?'active':''} onClick={()=>setForm({...form,billing_cycle:'monthly'})}>Monthly</button><button type="button" className={form.billing_cycle==='annual'?'active':''} onClick={()=>setForm({...form,billing_cycle:'annual'})}>Annual</button></div></div><div className="dg-product-choices"><button type="button" className={form.products.includes('portal')?'selected':''} onClick={()=>toggleProduct('portal')}><Layers3/><span><b>White-label portal</b><small>Branded workspace for your artists and team</small></span><i>{form.products.includes('portal')?<Check/>:<Plus/>}</i></button><button type="button" className={form.products.includes('api')?'selected':''} onClick={()=>toggleProduct('api')}><Code2/><span><b>DistroGrid API</b><small>Build your own interface on distribution infrastructure</small></span><i>{form.products.includes('api')?<Check/>:<Plus/>}</i></button></div>{form.products.map(product=><div className="dg-plan-section" key={product}><h3>{product==='portal'?'Choose a portal plan':'Choose an API plan'}</h3><div className="dg-apply-plans">{Object.entries(plans[product]||{}).map(([key,plan])=><button type="button" key={key} className={form[`${product}_plan`]===key?'selected':''} onClick={()=>setForm({...form,[`${product}_plan`]:key})}><span>{plan.name}</span><strong>{planPrice(product,key)}</strong><small>{planDetail(product,plan)}</small><i>{form[`${product}_plan`]===key?<Check/>:null}</i></button>)}</div></div>)}</section><section><div className="dg-apply-section-head"><span>02</span><div><h2>Company details</h2><p>Tell us who will operate the account.</p></div></div><div className="dg-form-grid"><label>Company name<input required value={form.company_name} onChange={e=>setForm({...form,company_name:e.target.value})}/></label><label>Your name<input required value={form.contact_name} onChange={e=>setForm({...form,contact_name:e.target.value})}/></label><label>Work email<input required type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label><label>Company website<input value={form.website} placeholder="https://" onChange={e=>setForm({...form,website:e.target.value})}/></label><label>Expected active artists<input min="0" type="number" value={form.expected_artists} onChange={e=>setForm({...form,expected_artists:Number(e.target.value)})}/></label><label>Expected yearly submissions<input min="0" type="number" value={form.expected_submissions} onChange={e=>setForm({...form,expected_submissions:Number(e.target.value)})}/></label></div><label>Anything else we should know?<textarea rows="4" value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></label></section><aside className="dg-application-summary"><div><small>YOUR REQUEST</small>{form.products.map(product=>{const key=form[`${product}_plan`];return <p key={product}><span><b>{plans?.[product]?.[key]?.name}</b><small>{product==='portal'?'White-label portal':'API access'}</small></span><strong>{planPrice(product,key)}</strong></p>})}<hr/><p><span><b>Billing</b><small>Charged by The Record Base after approval</small></span><strong>{form.billing_cycle}</strong></p></div>{error&&<p className="dg-error">{error}</p>}<button className="dg-button" disabled={state==='saving'||!form.products.length}>{state==='saving'?'Sending…':'Submit application'} <ArrowRight/></button><small>No payment is collected with this application.</small></aside></form><Link className="dg-back" to="/">Back to DistroGrid</Link></main></div>;
}

function TenantLogin({ audience }) {
  const portal = usePortalBrand(); const nav=useNavigate();
  const [form,setForm]=useState({email:'',password:'',remember_me:true}); const [error,setError]=useState(''); const [loading,setLoading]=useState(false);
  const staff = audience === 'staff';
  const submit=async e=>{e.preventDefault();setError('');setLoading(true);try{await dg.login({...form,audience,hostname:window.location.hostname,portal_slug:portal?.portal_slug||undefined});nav(staff?'/admin/workspace':'/workspace')}catch(err){setError(err.response?.data?.detail||'Could not sign in')}finally{setLoading(false)}};
  const company = portal?.branding?.brand_name || portal?.company_name || 'DistroGrid';
  return <div className="dg-auth dg-tenant-auth"><form className="dg-auth-panel" onSubmit={submit}><Brand/><small>{staff?'STAFF PORTAL':'ARTIST PORTAL'}</small><h1>{staff?'Run your distribution operation.':'Welcome back.'}</h1><p>{portal?.branding?.portal_copy || (staff?`Sign in to manage ${company} artists, approvals, billing, and delivery.`:`Upload releases, respond to updates, and view delivery and statements from ${company}.`)}</p><label>Email or username<input autoComplete="username" required value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label><label>Password<input autoComplete="current-password" type="password" required value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/></label><div className="dg-auth-options"><label><input type="checkbox" checked={form.remember_me} onChange={e=>setForm({...form,remember_me:e.target.checked})}/> Remember me</label><Link to="/forgot-password">Forgot password?</Link></div>{error&&<p className="dg-error">{error}</p>}<button className="dg-button" disabled={loading}>{loading?'Signing in…':'Sign in'} <ArrowRight/></button>{staff?<Link className="dg-back" to="/login">Artist sign-in</Link>:portal?.artist_signup_enabled&&<Link className="dg-back" to="/signup">Create an artist account</Link>}</form></div>;
}

function PortalSignup() {
  const portal = usePortalBrand(); const [params]=useSearchParams(); const nav=useNavigate(); const token=params.get('invite');
  const [password,setPassword]=useState(''); const [confirm,setConfirm]=useState(''); const [error,setError]=useState(''); const [loading,setLoading]=useState(false);
  const [name,setName]=useState(''); const [email,setEmail]=useState(''); const [submitted,setSubmitted]=useState(false);
  const accept=async e=>{e.preventDefault();setError('');if(password!==confirm){setError('Passwords do not match.');return}setLoading(true);try{const {data}=await dg.acceptInvitation({token,password});const staff=['owner','admin','staff','reviewer','finance','support'].includes(data.user?.role);nav(`${staff?'/admin':'/signin'}?invitation=accepted`,{replace:true})}catch(err){setError(err.response?.data?.detail||'This invitation could not be accepted.')}finally{setLoading(false)}};
  const signup=async e=>{e.preventDefault();setError('');if(password!==confirm){setError('Passwords do not match.');return}setLoading(true);try{await dg.signupArtist({portal_slug:portal.portal_slug,hostname:window.location.hostname,name,email,password});setSubmitted(true)}catch(err){setError(err.response?.data?.detail||'Could not create your account.')}finally{setLoading(false)}};
  if(token) return <div className="dg-auth dg-tenant-auth"><form className="dg-auth-panel" onSubmit={accept}><Brand/><small>ACCEPT INVITATION</small><h1>Create your portal password.</h1><p>Your role, tenant, and artist access were selected by the label administrator who invited you.</p><label>Password<input type="password" minLength="12" required value={password} onChange={e=>setPassword(e.target.value)}/></label><label>Confirm password<input type="password" minLength="12" required value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>{error&&<p className="dg-error">{error}</p>}<button className="dg-button" disabled={loading}>{loading?'Activating…':'Activate account'} <ArrowRight/></button></form></div>;
  if(submitted) return <div className="dg-auth dg-tenant-auth"><div className="dg-auth-panel"><Brand/><CheckCircle2/><h1>Signup received.</h1><p>Your label will review your account. You can sign in after they approve it.</p><Link className="dg-button" to="/login">Return to sign in</Link></div></div>;
  if(portal?.artist_signup_enabled && portal?.portal_slug) return <div className="dg-auth dg-tenant-auth"><form className="dg-auth-panel" onSubmit={signup}><Brand/><small>ARTIST SIGNUP</small><h1>Join {portal?.branding?.brand_name || portal?.company_name}.</h1><p>Create your artist account. Your label will approve access before you can sign in and submit releases.</p><label>Your name<input autoComplete="name" required value={name} onChange={e=>setName(e.target.value)}/></label><label>Email<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" autoComplete="new-password" minLength="12" required value={password} onChange={e=>setPassword(e.target.value)}/></label><label>Confirm password<input type="password" autoComplete="new-password" minLength="12" required value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>{error&&<p className="dg-error">{error}</p>}<button className="dg-button" disabled={loading}>{loading?'Creating account…':'Create account'} <ArrowRight/></button><Link className="dg-back" to="/login">Already have an account?</Link></form></div>;
  return <div className="dg-auth dg-tenant-auth"><div className="dg-auth-panel"><Brand/><small>ARTIST ACCESS</small><h1>Join {portal?.branding?.brand_name || portal?.company_name || 'this portal'}.</h1><p>Artist signup is controlled by the label. Invitations, plan selection, agreements, and identity requirements are applied before distribution access is activated.</p><a className="dg-button" href={`mailto:${portal?.support_email || 'support@therecordbase.com'}`}>Request an invitation <ArrowRight/></a><Link className="dg-back" to="/login">Already have an account?</Link></div></div>;
}

function ForgotPortalPassword() {
  const portal = usePortalBrand();
  const [email,setEmail]=useState(''); const [loading,setLoading]=useState(false); const [sent,setSent]=useState(false); const [error,setError]=useState('');
  const submit=async e=>{e.preventDefault();setLoading(true);setError('');try{await dg.requestPasswordReset({email,hostname:window.location.hostname,portal_slug:portal?.portal_slug||undefined});setSent(true)}catch{setError('Could not request a reset link. Please try again or contact support.')}finally{setLoading(false)}};
  return <div className="dg-auth dg-tenant-auth"><form className="dg-auth-panel" onSubmit={submit}><Brand/><small>ACCOUNT RECOVERY</small><h1>{sent?'Check your email.':'Reset your password.'}</h1>{sent?<p role="status">If an active account matches that email, a reset link will arrive shortly. Check your inbox and spam folder. The link expires in 30 minutes.</p>:<><p>Enter your account email. We’ll send you a link to choose a new password.</p><label>Email<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>{error&&<p className="dg-error" role="alert">{error}</p>}<button className="dg-button" disabled={loading}>{loading?'Requesting…':'Send reset link'} <ArrowRight/></button></>}<Link className="dg-back" to="/login">Artist sign-in</Link><Link className="dg-back" to="/admin">Staff sign-in</Link><a className="dg-back" href={`mailto:${portal?.support_email || 'support@therecordbase.com'}`}>Contact support</a></form></div>;
}

function ResetPortalPassword() {
  const portal=usePortalBrand(); const location=useLocation(); const nav=useNavigate();
  const [token]=useState(()=>new URLSearchParams(location.hash.slice(1)).get('token')||'');
  const [password,setPassword]=useState(''); const [confirm,setConfirm]=useState(''); const [loading,setLoading]=useState(false); const [done,setDone]=useState(false); const [error,setError]=useState('');
  useEffect(()=>{if(location.hash)nav('/reset-password',{replace:true})},[location.hash,nav]);
  const submit=async e=>{e.preventDefault();setError('');if(password!==confirm){setError('Passwords do not match.');return}setLoading(true);try{await dg.resetPassword({token,password,hostname:window.location.hostname,portal_slug:portal?.portal_slug||undefined});setDone(true);setPassword('');setConfirm('')}catch(err){setError(typeof err.response?.data?.detail==='string'?err.response.data.detail:'Could not update your password. Use 12 or more characters and at most 72 bytes.')}finally{setLoading(false)}};
  return <div className="dg-auth dg-tenant-auth"><form className="dg-auth-panel" onSubmit={submit}><Brand/><small>ACCOUNT RECOVERY</small><h1>{done?'Password updated.':'Choose a new password.'}</h1>{done?<p role="status">Your previous sessions have been signed out. Sign in with your new password.</p>:!token?<p role="alert">This reset link is missing or invalid. Request a new link to continue.</p>:<><p>Use at least 12 characters. This reset link can be used once.</p><label>New password<input type="password" autoComplete="new-password" minLength="12" maxLength="72" required value={password} onChange={e=>setPassword(e.target.value)}/></label><label>Confirm new password<input type="password" autoComplete="new-password" minLength="12" maxLength="72" required value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>{error&&<p className="dg-error" role="alert">{error}</p>}<button className="dg-button" disabled={loading}>{loading?'Updating…':'Update password'} <ArrowRight/></button></>}<Link className="dg-back" to="/login">Artist sign-in</Link><Link className="dg-back" to="/admin">Staff sign-in</Link>{!done&&<Link className="dg-back" to="/forgot-password">Request a new reset link</Link>}</form></div>;
}

function WorkspaceShell({children,user,tenant,entitlements,onLogout,basePath='/workspace',active='overview',demo=false}) {
  const items = [
    ['overview','',BarChart3,'Overview',null], ['releases','/releases',FileAudio2,isArtistAccount(user)?'Releases':'Release queue','releases:view'],
    ['artists','/artists',Users2,'Artists','artists:manage'], ['catalog','/catalog',Layers3,'Catalog','releases:view'],
    ['delivery','/delivery',RadioTower,'Delivery','releases:view'], ['api','/api',Code2,'API & webhooks','api:manage','api'],
    ['analytics','/analytics',TrendingUp,'Analytics','releases:view'], ['presaves','/presaves',Megaphone,'Pre-save pages','releases:view'],
    ['bulk','/bulk-upload',FolderUp,'Bulk upload','releases:approve'],
    ['earnings','/earnings',WalletCards,isArtistAccount(user)?'Earnings':'Royalties','royalties:view'],
    ['branding','/branding',Globe2,'Branding & domains','branding:manage'], ['send-email','/send-email',Mail,'Send email','emails:send'], ['billing','/billing',CreditCard,'Billing','billing:view'], ['settings','/settings',Settings2,'Settings',null],
  ].filter(([key, , , , permission, product])=>(!permission||tenantCan(user,permission))&&(!product||!!entitlements?.api_plan)&&(!isArtistAccount(user)||!['catalog','delivery','api','branding','billing','bulk','send-email'].includes(key)));
  useEffect(()=>{if(window.innerWidth<=600)document.querySelector('.dg-workspace>aside nav a.active')?.scrollIntoView({inline:'center',block:'nearest'});},[active]);
  const analyticsNew=!demo&&active!=='analytics'&&!!user?.analytics_updated_at&&user.analytics_updated_at>(user.analytics_seen_at||'');
  const billingIssue=!demo&&!isArtistAccount(user)&&!tenant?.billing_exempt&&['past_due','unpaid','incomplete_expired'].includes(tenant?.subscription_status);
  return <div className="dg-workspace"><aside><Brand/>{demo&&<span className="dg-demo-account-label">Demo account</span>}<nav>{items.map(([key,path,Icon,label])=><Link key={key} className={`${active===key?'active ':''}nav-${key}`.trim()} to={`${basePath}${path}`}><Icon/>{label}{key==='analytics'&&analyticsNew&&<em className="dg-nav-new" aria-label="new data">New</em>}</Link>)}{!isArtistAccount(user)&&<a className="dg-workspace-docs" href="https://distrogrid.therecordbase.com/docs" target="_blank" rel="noreferrer"><Code2/> API documentation</a>}</nav><div className="dg-account"><span>{(user?.name||'DG').slice(0,2).toUpperCase()}</span><div><b>{user?.name}</b><small>{demo?'Demo account':tenant?.company_name}</small></div><button onClick={onLogout}><LogOut/></button></div></aside><main>{demo&&!basePath.startsWith('/demo/artist')&&<DemoModeSwitch/>}{analyticsNew&&active==='overview'&&<div className="dg-analytics-alert"><TrendingUp/><span><b>New streaming numbers are in.</b> The Record Base just added store data{isArtistAccount(user)?' for your releases':' for your catalog'}.</span><Link to={`${basePath}/analytics`}>View analytics</Link></div>}{billingIssue&&<div className="dg-billing-alert" role="alert"><CircleAlert/><span><b>Payment needed</b> Your last DistroGrid payment didn’t go through. Update your card to keep the account active.</span>{tenantCan(user,'billing:view')&&<Link to={`${basePath}/billing`}>Open billing</Link>}</div>}{!isArtistAccount(user)&&<div className="dg-mobile-resources"><a href="https://distrogrid.therecordbase.com/docs" target="_blank" rel="noreferrer">API documentation</a>{tenantCan(user,"api:manage")&&entitlements?.api_plan&&<Link to={`${basePath}/api`}>API &amp; webhooks</Link>}</div>}{children}</main></div>;
}

function PlanTools({session}) {
  const [events,setEvents]=useState(null);const [error,setError]=useState('');
  const features=session.entitlements?.portal_features||[];
  const canAudit=features.includes('audit_trail')&&['owner','admin'].includes(session.user.role)&&tenantCan(session.user,'team:manage');
  const canExport=features.includes('catalog_export')&&tenantCan(session.user,'releases:view');
  if(!canAudit&&!canExport)return null;
  const load=async()=>{setError('');try{const {data}=await dg.getTenantActivity();setEvents(data.data||[])}catch(err){setError(err.response?.data?.detail||'Could not load activity.')}};
  return <section className="dg-panel dg-plan-tools"><header><div><h2>Plan tools</h2><p>Additional capabilities included in your portal tier.</p></div></header><div className="dg-actions">{canExport&&<a className="dg-secondary" href={`${dg.distroGridApi.defaults.baseURL}/tenant/catalog.csv`}>Download catalog CSV</a>}{canAudit&&<button className="dg-secondary" onClick={load}>View activity audit</button>}</div>{error&&<p role="alert">{error}</p>}{events&&<div className="dg-docs-table-wrap"><table><thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Target</th></tr></thead><tbody>{events.map((event,index)=><tr key={event.id||index}><td>{event.created_at}</td><td>{event.action}</td><td>{event.actor}</td><td>{event.target}</td></tr>)}</tbody></table>{!events.length&&<p>No tenant activity yet.</p>}</div>}</section>;
}

const statusLabel = (value, fallback) => String(value || fallback).replaceAll('_', ' ').toLowerCase();
const greeting = () => { const hour = new Date().getHours(); return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'; };

function WorkspaceOverview({ session, releases, onLogout, preview = false, basePath='/workspace' }) {
  const counts={review:releases.filter(r=>r.status==='label_review').length,moderation:releases.filter(r=>['PENDING','PROCESSING','REVIEW'].includes(r.moderation_status)).length,live:releases.filter(r=>r.status==='live').length};
  const canWrite=canCreateRelease(session.user);
  const artistAccount=isArtistAccount(session.user);
  const limits=session.entitlements?.limits||{};
  const planLabel=value=>value?value.replaceAll('_',' ').replace(/\b\w/g,letter=>letter.toUpperCase()):'Not included';
  const health = preview
    ? [['Domain & SSL','Verified'],['Branded email','Healthy'],['quality review','Operational'],['Delivery provider','Operational']]
    : [['Domain & SSL','Needs configuration'],['Branded email','SPF / DKIM pending'],['quality review','Operational'],['Delivery provider','Operational']];
  const includedFeatures=[...new Set([...(session.entitlements?.portal_features||[]),...(session.entitlements?.api_features||[])])];
  return <WorkspaceShell {...session} onLogout={onLogout} basePath={basePath} active="overview" demo={preview}>
    <div className="dg-work-head"><div><small>{session.tenant.company_name.toUpperCase()}</small><h1>{artistAccount?'Ready to release something new?':`${greeting()}, ${session.user.name?.split(' ')[0]}.`}</h1><p>{artistAccount?'Start a release, add your artwork and masters, then send it to your label for review.':'Here’s what needs attention across your release operation.'}</p></div>{canWrite&&<Link className="dg-button" to={`${basePath}/releases/new`}><Plus/> {artistAccount?'Upload your release':'New release'}</Link>}</div>
    {preview&&<div className="dg-preview-note"><span>Demo account</span><p>Explore every area using representative catalog and operations data. Nothing here affects a live tenant.</p></div>}
    {artistAccount?<section className="dg-entitlement-card"><div><small>RELEASE UPLOAD</small><h2>Upload your release today.</h2><p>Use the same store-facing metadata, artwork rules, audio requirements, and review steps as The Record Base.</p></div><div className="dg-entitlement-access"><small>WHAT YOU WILL NEED</small><div><span>Release details and date</span><span>Artist identity</span><span>Square artwork</span><span>Audio for every track</span></div></div></section>:<section className="dg-entitlement-card"><div><small>ACCOUNT PLAN</small><h2>{session.entitlements?.portal_plan?`${planLabel(session.entitlements.portal_plan)} portal`:'Portal not included'}{session.entitlements?.api_plan?` · ${planLabel(session.entitlements.api_plan)} API`:''}</h2><p>Current account limits are applied to roster, staff access, and API usage.</p></div><div className="dg-entitlement-limits">{session.entitlements?.portal_plan&&<><span><b>{limits.artists??'Custom'}</b><small>active artists</small></span><span><b>{limits.staff??'Unlimited'}</b><small>staff seats</small></span></>}{session.entitlements?.api_plan&&<><span><b>{limits.api_requests_per_month?.toLocaleString()??'Custom'}</b><small>API requests / month</small></span><span><b>{limits.api_keys??'Custom'}</b><small>API keys</small></span><span><b>{limits.webhook_endpoints??'Custom'}</b><small>webhook endpoints</small></span></>}</div><div className="dg-entitlement-access"><small>INCLUDED WORKFLOW</small><div>{(includedFeatures||[]).slice(0,6).map(feature=><span key={feature}>{planFeatureLabels[feature]||feature}</span>)}</div></div></section>}
    <div className="dg-kpis"><article><span>{artistAccount?'Your releases':'Active releases'}</span><b>{releases.length}</b><small><Activity/> {artistAccount?'Your catalog':'Canonical catalog'}</small></article><article><span>Awaiting label review</span><b>{counts.review}</b><small><CircleAlert/> {artistAccount?'Your label is reviewing':'Your team’s action'}</small></article><article><span>In quality review</span><b>{counts.moderation}</b><small><ShieldCheck/> Checks run automatically; staff approves</small></article><article><span>Live releases</span><b>{counts.live}</b><small><RadioTower/> Store-level status</small></article></div>
    <div className="dg-work-grid"><section className="dg-panel"><header><div><h2>{artistAccount?'Your releases':'Release operations'}</h2><p>{artistAccount?'Your drafts, submissions, and delivery updates':'Latest tenant activity'}</p></div><Link to={`${basePath}/releases`}>View all</Link></header><div className="dg-release-table"><div className="head"><span>Release</span><span>Label state</span><span>quality review</span><span>Delivery</span></div>{releases.slice(0,6).map(r=><Link to={`${basePath}/releases/${r.id}`} key={r.id}><span><i>{(r.title||'R').slice(0,2).toUpperCase()}</i><b>{r.title}<small>{(r.primary_artists||[]).join(', ')}</small></b></span><span className="dg-pill">{r.distrogrid_label_status||'draft'}</span><span className="dg-pill">{r.moderation_status||'not started'}</span><span>{r.delivery_status||'not submitted'} <ChevronRight/></span></Link>)}{!releases.length&&<div className="dg-empty"><FileAudio2/><b>No releases yet</b><p>{artistAccount?'Upload your first release to begin.':'Create your first canonical release record.'}</p></div>}</div></section>{!artistAccount&&<aside className="dg-panel dg-health"><header><div><h2>Operational health</h2><p>Tenant readiness</p></div><b className="dg-pill green">Operational</b></header>{health.map(([a,b],i)=><div key={a}><i className={!preview&&i<2?'warn':''}/><span><b>{a}</b><small>{b}</small></span></div>)}</aside>}</div>
  </WorkspaceShell>;
}

function Workspace() {
  const portal = usePortalBrand();
  const nav=useNavigate(); const location=useLocation(); const basePath=location.pathname.startsWith('/admin/workspace')?'/admin/workspace':'/workspace'; const [session,setSession]=useState(); const [releases,setReleases]=useState([]); const [error,setError]=useState(false);
  useEffect(()=>{Promise.all([dg.getMe(),dg.getReleases()]).then(([me,list])=>{setSession(me.data);setReleases(list.data.data||[])}).catch(()=>setError(true))},[]);
  if(error) return <Navigate to={portal?'/signin':'/signin'} replace/>; if(!session) return <div className="dg-loading"><div/></div>; if(basePath.startsWith('/admin')&&isArtistAccount(session.user))return <Navigate to="/workspace" replace/>;
  return <WorkspaceOverview session={session} releases={releases} basePath={basePath} onLogout={async()=>{await dg.logout();nav('/')}}/>;
}

function WorkspaceReleases() {
  const nav=useNavigate(); const location=useLocation(); const basePath=location.pathname.startsWith('/admin/workspace')?'/admin/workspace':'/workspace'; const [session,setSession]=useState(); const [releases,setReleases]=useState([]);
  const reload=useCallback(()=>Promise.all([dg.getMe(),dg.getReleases()]).then(([me,list])=>{setSession(me.data);setReleases(list.data.data||[])}),[]);
  useEffect(()=>{reload()},[reload]);
  if(!session)return <div className="dg-loading"><div/></div>;
  if(basePath.startsWith('/admin')&&isArtistAccount(session.user))return <Navigate to="/workspace/releases" replace/>;
  const artistAccount=isArtistAccount(session.user);
  const canWrite=canCreateRelease(session.user);
  const queue=artistAccount?releases:releases.filter(r=>r.distrogrid_label_status==='submitted');
  const title=artistAccount?'Releases':'Release queue';
  const description=artistAccount?'Create a release, upload artwork and audio, then submit it to your label.':'Review artist submissions, request changes, approve for quality review, or reject with a reason.';
  return <WorkspaceShell {...session} basePath={basePath} active="releases" onLogout={()=>dg.logout().then(()=>nav('/'))}><DemoHeader eyebrow={artistAccount?'RELEASE WORKSPACE':'LABEL REVIEW'} title={title} description={description} action={canWrite?<Link className="dg-button" to={`${basePath}/releases/new`}><Plus/>New release</Link>:null}/><section className="dg-panel dg-demo-table"><header><div><h2>{artistAccount?'Your releases':'Awaiting your decision'}</h2><p>{queue.length} release{queue.length===1?'':'s'}</p></div></header><div className="dg-release-table"><div className="head"><span>Release</span><span>Label state</span><span>Quality review</span><span>Delivery</span></div>{queue.map(r=><Link to={`${basePath}/releases/${r.id}`} key={r.id}><span><i>{(r.title||'R').slice(0,2).toUpperCase()}</i><b>{r.title}<small>{(r.primary_artists||[]).join(', ')}</small></b></span><span className="dg-pill">{statusLabel(r.distrogrid_label_status,'draft')}</span><span className="dg-pill">{statusLabel(r.moderation_status,'not started')}</span><span>{statusLabel(r.delivery_status,'not submitted')} <ChevronRight/></span></Link>)}{!queue.length&&<div className="dg-empty"><FileAudio2/><b>{artistAccount?'No releases yet':'Queue is clear'}</b><p>{artistAccount?'Start with metadata, then add artwork and audio.':'New artist submissions will appear here for review.'}</p></div>}</div></section>{artistAccount&&(session.entitlements?.portal_features||[]).includes('catalog_migration')&&<ExistingCatalogPanel onLinked={reload}/>}</WorkspaceShell>;
}

function WorkspaceArtists() {
  const nav=useNavigate(); const location=useLocation(); const basePath=location.pathname.startsWith('/admin/workspace')?'/admin/workspace':'/workspace'; const [session,setSession]=useState(); const [artists,setArtists]=useState([]); const [form,setForm]=useState({name:'',spotify_uri:'',apple_artist_id:''}); const [editing,setEditing]=useState(null); const [message,setMessage]=useState('');
  const load=()=>Promise.all([dg.getMe(),dg.getArtists()]).then(([me,list])=>{setSession(me.data);setArtists(list.data.data||[])});
  useEffect(()=>{load()},[]);
  const create=async e=>{e.preventDefault();setMessage('');try{await dg.createArtist(form);setForm({name:'',spotify_uri:'',apple_artist_id:''});setMessage('Artist identity added. It is now available during release upload.');await load()}catch(err){setMessage(err.response?.data?.detail||'Could not add this artist.')}};
  const saveArtist=async e=>{e.preventDefault();setMessage('');try{await dg.updateArtist(editing.id,{name:editing.name,spotify_uri:editing.spotify_uri||'',apple_artist_id:editing.apple_artist_id||''});setEditing(null);setMessage('Artist identity updated.');await load()}catch(err){setMessage(err.response?.data?.detail||'Could not update this artist.')}};
  const toggleArtist=async artist=>{setMessage('');try{await dg.updateArtist(artist.id,{status:artist.status==='inactive'?'active':'inactive'});setMessage(artist.status==='inactive'?'Artist reactivated.':'Artist archived. Existing release history is preserved.');await load()}catch(err){setMessage(err.response?.data?.detail||'Could not change this artist.')}};
  if(!session)return <div className="dg-loading"><div/></div>; if(basePath.startsWith('/admin')&&isArtistAccount(session.user))return <Navigate to="/workspace/artists" replace/>;
  const personal=['artist','label_client'].includes(session.user.role);
  const canManage=tenantCan(session.user,'artists:manage');
  return <WorkspaceShell {...session} basePath={basePath} active="artists" onLogout={()=>dg.logout().then(()=>nav('/'))}><DemoHeader eyebrow="ARTIST IDENTITIES" title={personal?'Your artists':'Artist roster'} description={personal?'Add and manage the artist identities you distribute. Other portal users cannot edit your roster.':canManage?'Manage tenant artist identities and their verification state.':'View tenant artist identities and verification state.'}/>{message&&<div className="dg-notice">{message}</div>}<div className={`dg-live-settings ${canManage?'dg-demo-two':''}`}>{canManage&&<section className="dg-panel dg-demo-brand"><h2>{editing?'Edit artist identity':personal?'Add your artist':'Add an artist identity'}</h2>{editing?<form onSubmit={saveArtist} className="dg-stack-form"><label>Artist name<input required value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})}/></label><label>Spotify artist URI<input value={editing.spotify_uri||''} onChange={e=>setEditing({...editing,spotify_uri:e.target.value})}/></label><label>Apple Music artist ID<input value={editing.apple_artist_id||''} onChange={e=>setEditing({...editing,apple_artist_id:e.target.value})}/></label><div className="dg-form-actions"><button type="button" className="dg-secondary" onClick={()=>setEditing(null)}>Cancel</button><button className="dg-button">Save artist</button></div></form>:<form onSubmit={create} className="dg-stack-form"><label>Artist name<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Spotify artist URI <small>Optional for a brand-new artist</small><input placeholder="spotify:artist:…" value={form.spotify_uri} onChange={e=>setForm({...form,spotify_uri:e.target.value})}/></label><label>Apple Music artist ID <small>Optional for a brand-new artist</small><input value={form.apple_artist_id} onChange={e=>setForm({...form,apple_artist_id:e.target.value})}/></label><button className="dg-button"><Plus/>Add artist</button></form>}</section>}<section className="dg-panel"><header><div><h2>{personal?'Your roster':'Tenant roster'}</h2><p>{artists.filter(a=>a.status!=='inactive').length} active · {artists.filter(a=>a.status==='inactive').length} archived</p></div></header><div className="dg-settings-list dg-manage-list">{artists.map(artist=><div key={artist.id} className={artist.status==='inactive'?'is-inactive':''}><span>{artist.name.slice(0,2).toUpperCase()}</span><div><b>{artist.name}</b><small>{artist.spotify_uri||artist.apple_artist_id||'Store profiles added during release review'}</small></div><em>{artist.status==='inactive'?'archived':artist.verification_status||'pending'}</em>{canManage&&<div className="dg-row-actions"><button onClick={()=>setEditing({...artist})}>Edit</button><button onClick={()=>toggleArtist(artist)}>{artist.status==='inactive'?'Restore':'Archive'}</button></div>}</div>)}{!artists.length&&<div className="dg-empty"><Users2/><b>No artist identities yet</b><p>{canManage?'Add the first artist before creating a release.':'No artist identities are available.'}</p></div>}</div></section></div></WorkspaceShell>;
}

function PermissionPicker({value=[],onChange,disabled=false,role='artist'}) {
  const selected=new Set(value);
  const options=tenantPermissionOptions.filter(([key])=>key!=='releases:create'||isArtistAccount({role}));
  return <div className="dg-permission-grid">{options.map(([key,label])=><label key={key}><input type="checkbox" disabled={disabled} checked={selected.has(key)} onChange={e=>onChange(e.target.checked?[...selected,key]:[...selected].filter(item=>item!==key))}/><span><b>{label}</b><small>{key}</small></span></label>)}</div>;
}

function WorkspaceSettings() {
  const nav=useNavigate(); const location=useLocation(); const basePath=location.pathname.startsWith('/admin/workspace')?'/admin/workspace':'/workspace';
  const [session,setSession]=useState(); const [members,setMembers]=useState([]); const [invites,setInvites]=useState([]);
  const [form,setForm]=useState({name:'',email:'',role:'artist',permissions:rolePermissionDefaults.artist}); const [inviteUrl,setInviteUrl]=useState(''); const [message,setMessage]=useState(''); const [editingMember,setEditingMember]=useState(null);
  const toggleSignup=async()=>{setMessage('');try{const enabled=!(session.tenant.artist_signup_enabled ?? true);await dg.updateArtistSignup(enabled);setMessage(enabled?'Artist signup enabled. New accounts require your approval.':'Artist signup disabled. Invitations still work.');await load()}catch(err){setMessage(err.response?.data?.detail||'Could not update signup settings.')}};
  const load=async()=>{const me=await dg.getMe();setSession(me.data);if(tenantCan(me.data.user,'team:manage')){const [memberRows,inviteRows]=await Promise.all([dg.getMembers(),dg.getInvitations()]);setMembers(memberRows.data.data||[]);setInvites(inviteRows.data.data||[])}};
  useEffect(()=>{load()},[]);
  const setRole=role=>setForm(current=>({...current,role,permissions:[...(rolePermissionDefaults[role]||[])]}));
  const invite=async e=>{e.preventDefault();setMessage('');try{const {data}=await dg.createInvitation(form);const url=data.invite_url||`https://distrogrid.therecordbase.com/${session.tenant.portal_slug}/signup?invite=${encodeURIComponent(data.token)}`;setInviteUrl(url);setMessage(data.email_sent?'Invitation email sent from your verified portal sender.':'Invitation created. Copy the one-time link below.');setForm({name:'',email:'',role:'artist',permissions:rolePermissionDefaults.artist});await load()}catch(err){setMessage(err.response?.data?.detail||'Could not create invitation.')}};
  const changeMember=async (member,changes)=>{setMessage('');try{await dg.updateMember(member.id,changes);setMessage('Team access updated.');setEditingMember(null);await load()}catch(err){setMessage(err.response?.data?.detail||'Could not update this team member.')}};
  const cancelInvite=async invitation=>{setMessage('');try{await dg.cancelInvitation(invitation.id);setMessage('Invitation cancelled.');await load()}catch(err){setMessage(err.response?.data?.detail||'Could not cancel this invitation.')}};
  if(!session)return <div className="dg-loading"><div/></div>; if(basePath.startsWith('/admin')&&isArtistAccount(session.user))return <Navigate to="/workspace/settings" replace/>;
  const admin=tenantCan(session.user,'team:manage');
  return <WorkspaceShell {...session} basePath={basePath} active="settings" onLogout={()=>dg.logout().then(()=>nav('/'))}><DemoHeader eyebrow="ACCOUNT SETTINGS" title="Team and access" description={admin?'Invite staff or artists, choose their exact access, and control the two sign-in experiences.':'Review your account and manage your own artist identities.'}/>{message&&<div className="dg-notice">{message}</div>}{admin?<><section className="dg-panel dg-access-editor"><header><div><h2>Public artist signup</h2><p>When enabled, artists can create an account without an invite. You approve each account before access starts.</p></div><button className="dg-secondary" onClick={toggleSignup}>{(session.tenant.artist_signup_enabled ?? true)?'Disable signup':'Enable signup'}</button></header><p>Status: <b>{(session.tenant.artist_signup_enabled ?? true)?'Open, with approval':'Invite only'}</b></p></section><div className="dg-demo-two dg-live-settings"><section className="dg-panel dg-demo-brand"><h2>Invite a portal user</h2><p>Staff sign in at <b>/admin</b>. Artists and label clients sign in at <b>/login</b>.</p><form onSubmit={invite} className="dg-stack-form"><label>Name<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Email<input required type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label><label>Account type<select value={form.role} onChange={e=>setRole(e.target.value)}><optgroup label="Artist accounts"><option value="artist">Artist</option><option value="label_client">Label client</option></optgroup><optgroup label="Staff accounts"><option value="staff">Staff — release operations</option><option value="reviewer">Reviewer — approvals</option><option value="support">Support — read access</option><option value="finance">Finance — statements</option><option value="admin">Admin — configurable access</option></optgroup></select></label><div><b className="dg-field-title">Allowed areas</b><PermissionPicker role={form.role} value={form.permissions} onChange={permissions=>setForm({...form,permissions})}/></div><button className="dg-button"><UserPlus/>Create invitation</button>{inviteUrl&&<label>One-time invitation link<textarea readOnly rows="3" value={inviteUrl} onFocus={e=>e.target.select()}/></label>}</form></section><section className="dg-panel"><header><div><h2>Team access</h2><p>{members.filter(m=>m.status==='active').length} active users · {members.filter(m=>m.status==='pending_approval').length} awaiting approval · {invites.filter(i=>i.status==='pending').length} invitations</p></div></header><div className="dg-settings-list dg-manage-list">{[...members].sort((a,b)=>(a.status==='pending_approval'?0:1)-(b.status==='pending_approval'?0:1)).map(member=><div key={member.id} className={member.status==='suspended'?'is-inactive':''}><span>{member.name.slice(0,2).toUpperCase()}</span><div><b>{member.name}</b><small>{member.email} · {(member.permissions||rolePermissionDefaults[member.role]||[]).length} permissions</small></div>{member.role==='owner'?<em>owner</em>:member.status==='pending_approval'?<><em>Awaiting approval</em><button onClick={()=>changeMember(member,{status:'active'})}>Approve</button><button onClick={()=>changeMember(member,{status:'suspended'})}>Decline</button></>:<><select aria-label={`Role for ${member.name}`} value={member.role} disabled={member.id===session.user.id} onChange={e=>changeMember(member,{role:e.target.value})}><option value="artist">Artist</option><option value="label_client">Label client</option><option value="staff">Staff</option><option value="reviewer">Reviewer</option><option value="support">Support</option><option value="finance">Finance</option><option value="admin">Admin</option></select><button disabled={member.id===session.user.id} onClick={()=>setEditingMember({...member,permissions:[...(member.permissions||rolePermissionDefaults[member.role]||[])]})}>Access</button><button disabled={member.id===session.user.id} onClick={()=>changeMember(member,{status:member.status==='suspended'?'active':'suspended'})}>{member.status==='suspended'?'Restore':'Suspend'}</button></>}</div>)}{invites.filter(i=>i.status==='pending').map(invitation=><div key={invitation.id} className="pending-invite"><span><UserPlus/></span><div><b>{invitation.name}</b><small>{invitation.email} · invitation pending · {(invitation.permissions||[]).length} permissions</small></div><em>{invitation.role}</em><button onClick={()=>cancelInvite(invitation)}>Cancel</button></div>)}</div></section></div>{editingMember&&<section className="dg-panel dg-access-editor"><header><div><h2>Access for {editingMember.name}</h2><p>Backend authorization and navigation both follow these permissions.</p></div><button onClick={()=>setEditingMember(null)}>Close</button></header><PermissionPicker role={editingMember.role} value={editingMember.permissions} onChange={permissions=>setEditingMember({...editingMember,permissions})}/><div className="dg-form-actions"><button className="dg-button" onClick={()=>changeMember(editingMember,{permissions:editingMember.permissions})}>Save access</button></div></section>}</>:<div className="dg-demo-two dg-live-settings"><section className="dg-panel dg-demo-brand"><h2>Your access</h2><label>Name<input readOnly value={session.user.name||''}/></label><label>Email<input readOnly value={session.user.email||''}/></label><label>Role<input readOnly value={session.user.role||'artist'}/></label></section><section className="dg-panel dg-demo-brand"><h2>Artist management</h2><p>Your artist identities are private to your account. Add an artist once, then select that identity during every release upload.</p><Link className="dg-button" to={`${basePath}/artists`}>Manage your artists <ArrowRight/></Link></section></div>}</WorkspaceShell>;
}

function WorkspaceApi() {
  const nav = useNavigate();
  const location = useLocation();
  const basePath = location.pathname.startsWith('/admin/workspace') ? '/admin/workspace' : '/workspace';
  const [session, setSession] = useState();
  const [keys, setKeys] = useState([]);
  const [webhooks, setWebhooks] = useState([]);
  const [form, setForm] = useState({name:'Portal integration',environment:'test',scopes:['releases:read','releases:write','assets:write','submissions:write','delivery:read']});
  const [webhookForm, setWebhookForm] = useState({name:'Status updates',url:'',environment:'test',events:['release.moderation.completed','delivery.status.changed']});
  const [secret, setSecret] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [message, setMessage] = useState('');
  const [deliveryView, setDeliveryView] = useState(null);
  const load = async () => {
    const me = await dg.getMe();
    setSession(me.data);
    if (tenantCan(me.data.user,'api:manage') && me.data.entitlements?.api_plan) {
      const [keyResponse, webhookResponse] = await Promise.all([dg.getTenantApiKeys(), dg.getTenantWebhooks()]);
      setKeys(keyResponse.data.data || []);
      setWebhooks(webhookResponse.data.data || []);
    }
  };
  useEffect(() => { load().catch(() => setMessage('Could not load developer settings.')); }, []);
  const create = async e => {
    e.preventDefault(); setMessage(''); setSecret('');
    try {
      const {data} = await dg.createTenantApiKey(form);
      setSecret(data.key);
      setMessage('API key created. Copy it now; DistroGrid stores only its hash.');
      await load();
    } catch (err) { setMessage(err.response?.data?.detail || 'Could not create API key.'); }
  };
  const revoke = async key => {
    const reason = window.prompt(`Why are you revoking ${key.name}?`);
    if (!reason) return;
    try { await dg.revokeTenantApiKey(key.id,{reason}); setMessage('API key revoked.'); await load(); }
    catch (err) { setMessage(err.response?.data?.detail || 'Could not revoke API key.'); }
  };
  const createWebhook = async e => {
    e.preventDefault(); setMessage(''); setWebhookSecret('');
    try {
      const {data} = await dg.createTenantWebhook(webhookForm);
      setWebhookSecret(data.signing_secret);
      setWebhookForm(current => ({...current,url:''}));
      setMessage('Webhook created. Copy its signing secret now.');
      await load();
    } catch (err) { setMessage(err.response?.data?.detail || 'Could not create webhook.'); }
  };
  const disableWebhook = async webhook => {
    if (!window.confirm(`Disable ${webhook.name}?`)) return;
    try { await dg.disableTenantWebhook(webhook.id); setMessage('Webhook disabled.'); await load(); }
    catch (err) { setMessage(err.response?.data?.detail || 'Could not disable webhook.'); }
  };
  const testWebhook = async webhook => {
    try { const {data}=await dg.testTenantWebhook(webhook.id,webhook.events[0]); setMessage(`Test event ${data.event_id} queued. Check delivery history for the result.`); }
    catch(err){setMessage(err.response?.data?.detail||'Could not queue a test event.');}
  };
  const viewDeliveries = async webhook => {
    try { const {data}=await dg.getWebhookDeliveries(webhook.id); setDeliveryView({webhook,events:data.data||[]}); }
    catch(err){setMessage(err.response?.data?.detail||'Could not load delivery history.');}
  };
  const retryDelivery = async event => {
    try { await dg.retryWebhookDelivery(deliveryView.webhook.id,event.id); await viewDeliveries(deliveryView.webhook);setMessage('Retry queued. The original event ID is preserved.'); }
    catch(err){setMessage(err.response?.data?.detail||'Could not retry this event.');}
  };
  if (!session) return <div className="dg-loading"><div/></div>;
  if (!tenantCan(session.user,'api:manage')) return <Navigate to={basePath} replace/>;
  if (!session.entitlements?.api_plan) return <WorkspaceShell {...session} basePath={basePath} active="api" onLogout={()=>dg.logout().then(()=>nav('/'))}><DemoHeader eyebrow="DEVELOPER ACCESS" title="API access is a separate plan" description="Add a DistroGrid API subscription to this tenant to issue scoped test and live keys."/><section className="dg-panel dg-demo-brand"><p>Portal access does not include API usage. Your tenant and artists can continue using the white-label portal while API access is reviewed and activated separately.</p><Link className="dg-button" to="/pricing">Compare API plans <ArrowRight/></Link></section></WorkspaceShell>;
  return <WorkspaceShell {...session} basePath={basePath} active="api" onLogout={()=>dg.logout().then(()=>nav('/'))}>
    <DemoHeader eyebrow="DEVELOPER ACCESS" title="API & webhooks" description="Create test and live credentials. Live submissions enter quality checks and remain in Staff Queue for approval."/>
    {message&&<div className="dg-notice" role="status">{message}</div>}
    <div className="dg-demo-two dg-live-settings">
      <section className="dg-panel dg-entitlement-card"><h2>{fallbackPlans.api[session.entitlements?.api_plan]?.name} features</h2><div className="dg-docs-scopes">{(session.entitlements?.api_features||[]).map(feature=><span key={feature}>{planFeatureLabels[feature]||feature}</span>)}</div><p>Growth adds /analytics/releases and /catalog/export. Scale also adds /usage. The API checks both your plan and key scope.</p></section><section className="dg-panel dg-demo-brand"><h2>Create API key</h2><form onSubmit={create} className="dg-stack-form"><label>Key name<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Environment<select value={form.environment} onChange={e=>setForm({...form,environment:e.target.value})}><option value="test">Test — sandbox validation</option><option value="live">Live — production submissions</option></select></label><div><b className="dg-field-title">API scopes</b><div className="dg-permission-grid">{['releases:read','releases:write','assets:write','submissions:write','delivery:read','royalties:read','analytics:read','webhooks:manage'].map(scope=><label key={scope}><input type="checkbox" checked={form.scopes.includes(scope)} onChange={e=>setForm({...form,scopes:e.target.checked?[...form.scopes,scope]:form.scopes.filter(item=>item!==scope)})}/><span><b>{scope}</b></span></label>)}</div></div><button className="dg-button"><KeyRound/>Create key</button>{secret&&<label>One-time API key<textarea readOnly rows="3" value={secret} onFocus={e=>e.target.select()}/></label>}</form></section>
      <section className="dg-panel"><header><div><h2>Credentials</h2><p>{keys.filter(key=>key.status==='active').length} active keys</p></div></header><div className="dg-settings-list dg-manage-list">{keys.map(key=><div key={key.id} className={key.status!=='active'?'is-inactive':''}><span><KeyRound/></span><div><b>{key.name}</b><small>{key.prefix}… · {key.environment} · {(key.scopes||[]).length} scopes</small></div><em>{key.status}</em>{key.status==='active'&&<button onClick={()=>revoke(key)}>Revoke</button>}</div>)}{!keys.length&&<div className="dg-empty"><KeyRound/><b>No API keys yet</b><p>Create a test key to begin integration.</p></div>}</div></section>
      <section className="dg-panel dg-demo-brand"><h2>Create webhook</h2><p>Receive HMAC-SHA256 signed moderation and delivery status events. Test and live endpoints are separate.</p><form onSubmit={createWebhook} className="dg-stack-form"><label>Endpoint name<input required value={webhookForm.name} onChange={e=>setWebhookForm({...webhookForm,name:e.target.value})}/></label><label>HTTPS endpoint<input required type="url" placeholder="https://example.com/webhooks/distrogrid" value={webhookForm.url} onChange={e=>setWebhookForm({...webhookForm,url:e.target.value})}/></label><label>Environment<select value={webhookForm.environment} onChange={e=>setWebhookForm({...webhookForm,environment:e.target.value})}><option value="test">Test</option><option value="live">Live</option></select></label><div><b className="dg-field-title">Events</b><div className="dg-permission-grid">{['release.moderation.completed','delivery.status.changed'].map(event=><label key={event}><input type="checkbox" checked={webhookForm.events.includes(event)} onChange={e=>setWebhookForm({...webhookForm,events:e.target.checked?[...webhookForm.events,event]:webhookForm.events.filter(item=>item!==event)})}/><span><b>{event}</b></span></label>)}</div></div><button className="dg-button" disabled={!webhookForm.events.length}>Create webhook</button>{webhookSecret&&<label>One-time signing secret<textarea readOnly rows="3" value={webhookSecret} onFocus={e=>e.target.select()}/></label>}</form><small>Verify X-DistroGrid-Signature as HMAC-SHA256 of X-DistroGrid-Timestamp, a period, and the raw request body. Reject stale timestamps.</small></section>
      <section className="dg-panel"><header><div><h2>Webhook endpoints</h2><p>{webhooks.filter(webhook=>webhook.status==='active').length} active endpoints</p></div></header><div className="dg-settings-list dg-manage-list">{webhooks.map(webhook=><div key={webhook.id} className={webhook.status!=='active'?'is-inactive':''}><span><RadioTower/></span><div><b>{webhook.name}</b><small>{webhook.environment || 'legacy'} · {webhook.url} · {(webhook.events||[]).join(', ')}</small><small>{webhook.status==='needs_rotation'?'Recreate this endpoint to generate a usable signing secret.':`Last delivered: ${webhook.last_delivery_at || 'Never'} · Failures: ${webhook.failure_count || 0}`}</small></div><em>{webhook.status}</em>{webhook.status==='active'&&<div className="dg-row-actions"><button onClick={()=>testWebhook(webhook)}>Send test</button><button onClick={()=>viewDeliveries(webhook)}>Deliveries</button><button onClick={()=>disableWebhook(webhook)}>Disable</button></div>}</div>)}{!webhooks.length&&<div className="dg-empty"><RadioTower/><b>No webhooks yet</b><p>Create a test endpoint to receive sandbox events.</p></div>}</div></section>
    </div>
    {deliveryView&&<section className="dg-panel dg-webhook-deliveries"><header><div><h2>Deliveries: {deliveryView.webhook.name}</h2><p>Ten attempts maximum. Failed events can be retried with their original ID.</p></div><button onClick={()=>viewDeliveries(deliveryView.webhook)}>Refresh</button><button onClick={()=>setDeliveryView(null)}>Close</button></header><div className="dg-settings-list">{deliveryView.events.map(event=><div key={event.id}><div><b>{event.event?.type}{event.event?.test?' · Test':''}</b><small>{event.id}</small><small>{event.last_error||event.delivered_at||event.next_attempt_at}</small></div><em>{event.status} · {event.attempts||0} failed attempts</em>{event.status==='failed'&&<button onClick={()=>retryDelivery(event)}>Retry</button>}</div>)}{!deliveryView.events.length&&<p>No events yet. Send a test to check this endpoint.</p>}</div></section>}
    <p><a className="dg-secondary" href="https://distrogrid.therecordbase.com/docs" target="_blank" rel="noreferrer">Read API documentation</a> · <a href="https://distrogrid.therecordbase.com/api/v1/openapi.json" target="_blank" rel="noreferrer">API schema</a> · <a href="https://distrogrid.therecordbase.com/api/v1/reference" target="_blank" rel="noreferrer">Scopes, fields and webhook contract</a></p>
  </WorkspaceShell>;
}

function WorkspaceBranding() {
  const nav=useNavigate(); const location=useLocation(); const basePath=location.pathname.startsWith('/admin/workspace')?'/admin/workspace':'/workspace'; const [session,setSession]=useState(); const [form,setForm]=useState({brand_name:'',logo_url:'',primary_color:'#0070F3',accent_color:'#10B981',typography:'Manrope',support_email:'',portal_copy:''}); const [portalSlug,setPortalSlug]=useState(''); const [customDomain,setCustomDomain]=useState(''); const [message,setMessage]=useState(''); const [checkingDomain,setCheckingDomain]=useState(false); const [logoUploading,setLogoUploading]=useState(false);
  useEffect(()=>{dg.getMe().then(({data})=>{setSession(data);setPortalSlug(data.tenant.portal_slug||'');setForm(current=>({...current,...(data.tenant.branding||{})}))})},[]);
  const save=async e=>{e.preventDefault();setMessage('');try{await dg.updateBranding(form);const {data}=await dg.updatePortalSlug(portalSlug);setPortalSlug(data.portal_slug);setSession(current=>({...current,tenant:{...current.tenant,portal_slug:data.portal_slug}}));if(session.tenant.portal_slug!==data.portal_slug){const pathname=window.location.pathname;const legacyPrefix=pathname.match(/^\/distrogrid\/[^/]+/)?.[0];const previousSlug=session.tenant.portal_slug;const oldPrefix=legacyPrefix||(previousSlug?`/${previousSlug}`:null);const newPrefix=legacyPrefix?`/distrogrid/${data.portal_slug}`:`/${data.portal_slug}`;const nextPath=oldPrefix?pathname.replace(oldPrefix,newPrefix):`${newPrefix}${pathname}`;window.location.assign(nextPath+window.location.search);return}setMessage('Branding and portal URL saved.')}catch(err){setMessage(err.response?.data?.detail||'Could not save portal settings.')}};
  const requestDomain=async e=>{e.preventDefault();setMessage('');try{const {data}=await dg.requestPortalDomain(customDomain);setMessage(data.message||`${data.hostname} is waiting for DNS.`);setCustomDomain('');const {data:updated}=await dg.getMe();setSession(updated)}catch(err){setMessage(err.response?.data?.detail||'Could not request this domain.')}};
  const checkDomain=async hostname=>{setCheckingDomain(true);setMessage('');try{const {data}=await dg.checkPortalDomain(hostname);setMessage(data.message||'DNS verification has been queued.');const {data:updated}=await dg.getMe();setSession(updated)}catch(err){setMessage(err.response?.data?.detail||'Could not check this domain.')}finally{setCheckingDomain(false)}};
  const uploadLogo=async file=>{if(!file)return;setLogoUploading(true);setMessage('');try{const {data}=await dg.uploadBrandingLogo(file);setForm(current=>({...current,logo_url:data.url}));setSession(current=>({...current,tenant:{...current.tenant,branding:data.branding||{...(current.tenant.branding||{}),logo_url:data.url}}}));setMessage('Portal logo uploaded. It is ready for your sign-in and workspace screens.')}catch(err){setMessage(err.response?.data?.detail||'Could not upload this logo.')}finally{setLogoUploading(false)}};
  const uploadFavicon = async file => {
    if (!file) return;
    setMessage('');
    try {
      const { data } = await dg.uploadBrandingFavicon(file);
      setForm(current => ({ ...current, favicon_url: data.url }));
      setSession(current => ({ ...current, tenant: { ...current.tenant, branding: data.branding } }));
      setMessage('Portal tab icon updated.');
    } catch (error) { setMessage(errorText(error, 'Could not upload the portal tab icon.')); }
  };
  if(!session)return <div className="dg-loading"><div/></div>; if(!tenantCan(session.user,'branding:manage'))return <Navigate to={basePath} replace/>;
  const slug=session.tenant.portal_slug||portalSlug;
  const platformBase=slug?`https://distrogrid.therecordbase.com/${slug}`:'Portal route will be assigned';
  const domains=(session.tenant.domains||[]).filter(domain=>domain?.status!=='disabled');
  const requestedDomain=[...domains].reverse().find(domain=>domain.hostname===session.tenant.primary_domain)||[...domains].reverse()[0];
  const instructions=requestedDomain?.instructions||{hostname:requestedDomain?.hostname,record_type:'CNAME',record_name:requestedDomain?.hostname,record_target:'wl.therecordbase.com'};
  const customBase=session.tenant.primary_domain?`https://${session.tenant.primary_domain}`:platformBase;
  const domainState=!requestedDomain?'Platform URL ready':requestedDomain.status==='verified'?'Secure & live':requestedDomain.certificate_status==='provisioning'?'Issuing certificate':requestedDomain.certificate_status==='retrying'?'Retrying certificate':'Waiting for CNAME';
  return <WorkspaceShell {...session} basePath={basePath} active="branding" onLogout={()=>dg.logout().then(()=>nav('/'))}><DemoHeader eyebrow="WHITE-LABEL PORTAL" title="Branding & domains" description="Set your portal URL, custom domain, and the identity artists and staff see."/>{message&&<div className="dg-notice">{message}</div>}<div className="dg-demo-two dg-live-settings"><section className="dg-panel dg-demo-brand"><h2>Portal identity</h2><form onSubmit={save} className="dg-stack-form"><label>Brand name<input value={form.brand_name} onChange={e=>setForm({...form,brand_name:e.target.value})}/></label><label className="dg-logo-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();uploadLogo(e.dataTransfer.files?.[0])}}><span>Portal logo</span><input aria-label="Upload a portal logo" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>uploadLogo(e.target.files?.[0])}/>{form.logo_url?<img src={form.logo_url} alt="Current portal logo"/>:<Image/>}<b>{logoUploading?'Uploading logo…':'Drop a logo here or choose a file'}</b><small>JPG, PNG, or WebP · up to 8MB</small></label><label>Portal tab icon<input type="file" accept="image/png,image/jpeg,image/webp,image/x-icon,image/vnd.microsoft.icon" onChange={event => uploadFavicon(event.target.files?.[0])}/><small>Defaults to your portal logo.</small>{form.favicon_url && <img src={form.favicon_url} alt="Current portal tab icon" width="32" height="32"/>}</label><div className="dg-color-row"><label>Primary color<input type="color" value={form.primary_color} onChange={e=>setForm({...form,primary_color:e.target.value})}/></label><label>Accent color<input type="color" value={form.accent_color} onChange={e=>setForm({...form,accent_color:e.target.value})}/></label></div><label>Typography<select value={!form.typography||form.typography==='Geist'?'Manrope':form.typography} onChange={e=>setForm({...form,typography:e.target.value})}><option value="Manrope">Unbounded + Manrope (default)</option><option value="Inter">Inter</option><option value="System">System default</option></select></label><label>Support email<input type="email" value={form.support_email} onChange={e=>setForm({...form,support_email:e.target.value})}/></label><label>Portal welcome copy<textarea rows="4" value={form.portal_copy} onChange={e=>setForm({...form,portal_copy:e.target.value})}/></label><label>Portal name<input required minLength="2" maxLength="48" pattern="[a-z0-9]+(-[a-z0-9]+)*" value={portalSlug} onChange={e=>setPortalSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,'').replace(/--+/g,'-'))}/><small>Artist sign-in: {platformBase}/login · Staff sign-in: {platformBase}/admin</small></label><button className="dg-button">Save branding & portal URL</button></form><form onSubmit={requestDomain} className="dg-stack-form dg-domain-request"><h2>Connect a custom domain</h2><p>Use a subdomain such as <b>portal.yourlabel.com</b>. Root domains are not supported by this CNAME setup.</p><div className="dg-domain-quickstart"><b>Before you request it</b><ol><li>Open DNS settings with the company where you manage <b>yourlabel.com</b>.</li><li>Create a <b>CNAME</b> record: use <b>portal</b> as the host/name (or your chosen subdomain) and <b>wl.therecordbase.com</b> as the target/value.</li><li>Set it to <b>DNS-only</b> — turn off Cloudflare or CDN proxying until the connection is confirmed.</li><li>Enter the complete address below. We will show the exact record, verify it, and issue HTTPS automatically.</li></ol></div><label>Custom portal domain<input required placeholder="portal.yourlabel.com" value={customDomain} onChange={e=>setCustomDomain(e.target.value)}/></label><button className="dg-secondary">Save domain & show setup record</button></form>{requestedDomain&&<section className="dg-domain-instructions"><header><div><small>DNS SETUP</small><h2>Connect {requestedDomain.hostname}</h2></div><b className={`dg-pill ${requestedDomain.status==='verified'?'green':''}`}>{domainState}</b></header><p>At your DNS provider, create the record below. We check it automatically and create a free TLS certificate once it resolves.</p><div className="dg-review-grid"><div><small>Record type</small><b>{instructions.record_type||'CNAME'}</b></div><div><small>Name / host</small><b>{instructions.record_name||requestedDomain.hostname}</b></div><div><small>Target / value</small><b>{instructions.record_target||instructions.record_value||'wl.therecordbase.com'}</b></div><div><small>Proxy setting</small><b>DNS-only</b></div></div><ol><li>Open DNS settings for the domain and add this CNAME record.</li><li>Use the full hostname above if your provider asks for a name; do not proxy it through Cloudflare or another CDN while it is connecting.</li><li>Return here after saving. DistroGrid verifies DNS, issues HTTPS, and activates your portal automatically.</li></ol>{requestedDomain.last_error&&<div className="dg-notice">{requestedDomain.last_error}</div>}<button type="button" className="dg-secondary" disabled={checkingDomain||requestedDomain.status==='verified'} onClick={()=>checkDomain(requestedDomain.hostname)}>{checkingDomain?'Checking connection…':requestedDomain.status==='verified'?'Connection verified':'Check connection now'}</button><small>When connected: artists use <b>https://{requestedDomain.hostname}/login</b> and staff use <b>https://{requestedDomain.hostname}/admin</b>.</small></section>}</section><section className="dg-panel dg-health"><header><div><h2>Domain readiness</h2><p>{customBase}</p></div><b className={`dg-pill ${session.tenant.primary_domain?'green':''}`}>{domainState}</b></header>{[['Artist sign-in',`${customBase}/login`],['Staff admin',`${customBase}/admin`],['Custom domain',session.tenant.primary_domain||requestedDomain?.hostname||'Not connected'],['HTTPS certificate',requestedDomain?.certificate_status==='active'?'Active and renewing automatically':requestedDomain?.certificate_status==='provisioning'?'Issuing automatically':'Issued after CNAME verification'],['Branded email',session.tenant.email_identity?.verification?.status==='verified'?`Sending from ${session.tenant.email_identity.from_email}`:'Set up below to send from your domain']].map(([name,status])=><div key={name}><i/><span><b>{name}</b><small>{status}</small></span></div>)}</section></div><EmailIdentityPanel/></WorkspaceShell>;
}

function WorkspaceOperations({type}) {
  const nav=useNavigate(); const location=useLocation(); const basePath=location.pathname.startsWith('/admin/workspace')?'/admin/workspace':'/workspace'; const [session,setSession]=useState(); const [releases,setReleases]=useState([]);
  useEffect(()=>{Promise.all([dg.getMe(),dg.getReleases()]).then(([me,list])=>{setSession(me.data);setReleases(list.data.data||[])})},[]);
  if(!session)return <div className="dg-loading"><div/></div>; if(isArtistAccount(session.user))return <Navigate to={basePath} replace/>;
  const catalog=type==='catalog';
  return <WorkspaceShell {...session} basePath={basePath} active={type} onLogout={()=>dg.logout().then(()=>nav('/'))}><DemoHeader eyebrow={catalog?'CANONICAL CATALOG':'DELIVERY NETWORK'} title={catalog?'Catalog':'Delivery'} description={catalog?'Shared release metadata, artist identities, and store-facing identifiers.':'Store-level delivery state and the next action for every submission.'}/><div className="dg-kpis"><article><span>Releases</span><b>{releases.length}</b><small>Canonical TRB records</small></article><article><span>Live</span><b>{releases.filter(r=>r.status==='live').length}</b><small>Delivered releases</small></article><article><span>Needs action</span><b>{releases.filter(r=>['blocked','rejected'].includes(r.delivery_status)).length}</b><small>Resolve before retry</small></article><article><span>In review</span><b>{releases.filter(r=>['PENDING','PROCESSING','REVIEW'].includes(r.moderation_status)).length}</b><small>Quality review</small></article></div><section className="dg-panel dg-demo-table"><header><div><h2>{catalog?'Catalog records':'Delivery status'}</h2><p>Tenant-scoped and updated from the canonical release</p></div></header><div className="dg-release-table"><div className="head"><span>Release</span><span>Label state</span><span>Quality review</span><span>Delivery</span></div>{releases.map(r=><Link to={`${basePath}/releases/${r.id}`} key={r.id}><span><i>{r.title.slice(0,2).toUpperCase()}</i><b>{r.title}<small>{(r.primary_artists||[]).join(', ')}</small></b></span><span className="dg-pill">{statusLabel(r.distrogrid_label_status,'')}</span><span className="dg-pill">{statusLabel(r.moderation_status,'')}</span><span>{statusLabel(r.delivery_status,'not submitted')} <ChevronRight/></span></Link>)}</div></section></WorkspaceShell>;
}

const demoSession = {user:{name:'Maya Chen',role:'owner'},tenant:{company_name:'Northline Music'},entitlements:{portal_plan:'pro',api_plan:'launch',portal_features:fallbackPlans.portal.pro.features,api_features:fallbackPlans.api.launch.features,usage:{portal_releases_this_year:412},limits:{portal_submissions_per_year:5000,artists:250,staff:10,api_requests_per_month:25000,api_keys:3,webhook_endpoints:5}}};
const demoReleases = [
  {id:'preview-1',title:'Midnight Service',primary_artists:['Arden Vale'],status:'label_review',distrogrid_label_status:'review',moderation_status:'not started',delivery_status:'not submitted'},
  {id:'preview-2',title:'Lucid Hours',primary_artists:['Mira North'],status:'moderation',distrogrid_label_status:'approved',moderation_status:'PENDING',delivery_status:'preflight queued'},
  {id:'preview-3',title:'Paper Planes',primary_artists:['Low Season'],status:'approved',distrogrid_label_status:'approved',moderation_status:'APPROVED',delivery_status:'delivered'},
  {id:'preview-4',title:'Afterimage',primary_artists:['June Park'],status:'live',distrogrid_label_status:'approved',moderation_status:'APPROVED',delivery_status:'live'},
  {id:'preview-5',title:'Static Bloom',primary_artists:['The Coastline'],status:'live',distrogrid_label_status:'approved',moderation_status:'APPROVED',delivery_status:'live'},
  {id:'preview-6',title:'Open Water',primary_artists:['Noah Gray'],status:'needs_fixes',distrogrid_label_status:'changes requested',moderation_status:'REVIEW',delivery_status:'blocked'},
];

function DemoHeader({eyebrow,title,description,action}) {
  return <div className="dg-demo-head"><div><small>{eyebrow}</small><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function DemoReleaseBuilder() {
  const [stage,setStage]=useState(1); const [message,setMessage]=useState(''); const steps=[['Metadata','Basic release info'],['Artists','Artist identity'],['Codes','Licensing'],['Splits','Revenue shares'],['Tracks','Artwork and audio'],['Review','Submit to label']];
  return <><DemoHeader eyebrow="RELEASE UPLOAD" title="Create a release" description="A staged release upload designed for artists."/><div className="dg-upload-steps">{steps.map(([name,detail],index)=><button key={name} className={stage===index+1?'active':stage>index+1?'done':''} onClick={()=>setStage(index+1)}><span>{stage>index+1?<Check/>:index+1}</span><b>{name}<small>{detail}</small></b></button>)}</div><div className="dg-upload-body"><section className="dg-panel dg-upload-stage">{stage===1&&<><h2>Release metadata</h2><p>Store-facing identity and schedule.</p><div className="dg-form-grid"><label>Release title<input defaultValue="Northern Lines"/></label><label>Release format<select defaultValue="Single"><option>Single</option><option>EP</option><option>Album</option></select></label><label>Genre<input defaultValue="Alternative"/></label><label>Language<input defaultValue="English"/></label><label>Label name<input defaultValue="Northline Music"/></label><label>Release date<input type="date" defaultValue="2026-11-20"/></label></div></>}{stage===2&&<><h2>Primary artist</h2><p>Artists select only identities owned by their portal account.</p><div className="dg-form-grid"><label>Primary artist<select defaultValue="Arden Vale"><option>Arden Vale</option><option>Mira North</option></select></label><label>Spotify mapping<input readOnly defaultValue="spotify:artist:2NORTHLINE"/></label></div><Link className="dg-secondary" to="/demo/artists"><Plus/>Manage artist identities</Link></>}{stage===3&&<><h2>Codes, licensing, and territories</h2><div className="dg-form-grid"><label>Licensing type<select defaultValue="Original"><option>Original</option><option>Cover</option><option>Licensed content</option></select></label><label>UPC / EAN<input placeholder="Assigned automatically if blank"/></label><label>Territories<input defaultValue="Worldwide"/></label><label>Delivery stores<input defaultValue="All eligible stores"/></label></div></>}{stage===4&&<><h2>Collaborator splits</h2><p>Add optional royalty shares before label review.</p><div className="dg-form-grid"><label>Collaborator email<input defaultValue="collaborator@example.com"/></label><label>Share percentage<input type="number" defaultValue="15"/></label></div><div className="dg-callout"><ShieldCheck/><span><b>Royalty controls stay with TRB.</b><small>Subscription revenue never enters this ledger.</small></span></div></>}{stage===5&&<><h2>Artwork and tracks</h2><p>Artwork and track audio use the same validation limits as TRB uploads.</p><div className="dg-asset-drop"><Image/><span><b>northern-lines-cover.jpg</b><small>3000 × 3000 · Ready</small></span></div><div className="dg-track-upload"><span>1</span><input defaultValue="Northern Lines"/><label><Music2/>northern-lines-master.wav</label></div><button className="dg-secondary"><Plus/>Add track</button></>}{stage===6&&<><h2>Review and submit</h2><div className="dg-review-grid">{[['Release','Northern Lines'],['Primary artist','Arden Vale'],['Format','Single'],['Release date','Nov 20, 2026'],['Artwork','Ready'],['Tracks','1 track · audio ready']].map(([label,value])=><div key={label}><small>{label}</small><b>{value}</b></div>)}</div><label className="dg-rights-check"><input type="checkbox" defaultChecked/><span><b>I control the rights needed to distribute this release.</b><small>Metadata, licensing, artwork, audio, and collaborators are accurate.</small></span></label></>}</section><aside className="dg-panel dg-validation"><h2>Release checklist</h2><div><CheckCircle2/><span><b>Metadata</b><small>All required fields complete.</small></span></div><div><Users2/><span><b>Artist identity</b><small>Owned by this portal user.</small></span></div><div><FileAudio2/><span><b>Primary assets</b><small>Artwork and track audio ready.</small></span></div><div className={stage===6?'':'pending'}><RadioTower/><span><b>Label submission</b><small>Available after rights confirmation.</small></span></div></aside></div><div className="dg-demo-actions">{message&&<span><CheckCircle2/> {message}</span>}<button type="button" className="dg-secondary" disabled={stage===1} onClick={()=>setStage(Math.max(1,stage-1))}>Back</button>{stage<6?<button type="button" className="dg-button" onClick={()=>setStage(stage+1)}>Save and continue <ArrowRight/></button>:<button type="button" className="dg-button" onClick={()=>setMessage('Demo release submitted to label review')}>Submit to label <ArrowRight/></button>}</div></>;
}

function DemoReleases() {
  const [query,setQuery]=useState('');
  const rows=demoReleases.filter(r=>`${r.title} ${r.primary_artists.join(' ')}`.toLowerCase().includes(query.toLowerCase()));
  return <><DemoHeader eyebrow="RELEASE QUEUE" title="Release queue" description="Review artist submissions, request changes, approve for quality review, or reject with a reason."/><section className="dg-panel dg-demo-table"><header><div><h2>All releases</h2><p>{rows.length} of {demoReleases.length} releases</p></div><div className="dg-demo-search"><Search/><input aria-label="Search releases" placeholder="Search releases" value={query} onChange={e=>setQuery(e.target.value)}/></div></header><div className="dg-release-table"><div className="head"><span>Release</span><span>Label state</span><span>Quality review</span><span>Delivery</span></div>{rows.map(r=><Link to={`/demo/releases/${r.id}`} key={r.id}><span><i>{r.title.slice(0,2).toUpperCase()}</i><b>{r.title}<small>{r.primary_artists.join(', ')}</small></b></span><span className="dg-pill">{statusLabel(r.distrogrid_label_status,'')}</span><span className="dg-pill">{statusLabel(r.moderation_status,'')}</span><span>{statusLabel(r.delivery_status,'')} <ChevronRight/></span></Link>)}{!rows.length&&<div className="dg-empty"><Search/><b>No matching releases</b><p>Try another title or artist.</p></div>}</div></section></>;
}

function DemoReleaseDetail({release}) {
  return <><DemoHeader eyebrow="RELEASE RECORD" title={release.title} description={`${release.primary_artists.join(', ')} · Canonical metadata and operations timeline.`} action={<Link className="dg-secondary" to="/demo/releases"><ArrowRight/> Back to releases</Link>}/><div className="dg-demo-two"><section className="dg-panel dg-demo-brand"><h2>Release metadata</h2>{[['Primary artist',release.primary_artists.join(', ')],['Label','Northline Music'],['Release date','October 18, 2026'],['Territories','Worldwide']].map(([label,value])=><label key={label}>{label}<input value={value} readOnly/></label>)}</section><section className="dg-panel dg-health"><header><div><h2>Operational state</h2><p>Latest workflow status</p></div><b className="dg-pill green">{statusLabel(release.status,'')}</b></header>{[['Label review',release.distrogrid_label_status],['Quality review',release.moderation_status],['Delivery',release.delivery_status],['Metadata validation','Passed']].map(([name,status])=><div key={name}><i/><span><b>{name}</b><small>{status}</small></span></div>)}</section></div></>;
}

function DemoArtists() {
  const [rows,setRows]=useState([
    {id:1,name:'Arden Vale',releases:'2 releases',status:'verified'},
    {id:2,name:'Mira North',releases:'1 release',status:'verified'},
    {id:3,name:'Low Season',releases:'1 release',status:'pending'},
  ]);
  const [draft,setDraft]=useState({name:'',spotify_uri:'',apple_artist_id:''}); const [editing,setEditing]=useState(null); const [message,setMessage]=useState('');
  const add=e=>{e.preventDefault();if(!draft.name.trim())return;setRows([...rows,{id:Date.now(),name:draft.name.trim(),releases:'0 releases',status:'pending'}]);setDraft({name:'',spotify_uri:'',apple_artist_id:''});setMessage('Demo artist added to the roster.')};
  const save=e=>{e.preventDefault();setRows(rows.map(row=>row.id===editing.id?{...row,name:editing.name}:row));setEditing(null);setMessage('Demo artist updated.')};
  const toggle=row=>{setRows(rows.map(item=>item.id===row.id?{...item,status:item.status==='archived'?'pending':'archived'}:item));setMessage(row.status==='archived'?'Demo artist restored.':'Demo artist archived.')};
  return <><DemoHeader eyebrow="ARTIST MANAGEMENT" title="Artists" description="Add identities, maintain store mappings, and archive artists without removing their release history."/>{message&&<div className="dg-notice">{message}</div>}<div className="dg-demo-two dg-live-settings"><section className="dg-panel dg-demo-brand"><h2>{editing?'Edit artist':'Add artist identity'}</h2><form className="dg-stack-form" onSubmit={editing?save:add}><label>Artist name<input required value={(editing||draft).name} onChange={e=>editing?setEditing({...editing,name:e.target.value}):setDraft({...draft,name:e.target.value})}/></label><label>Spotify artist URI<input placeholder="spotify:artist:…" value={(editing||draft).spotify_uri||''} onChange={e=>editing?setEditing({...editing,spotify_uri:e.target.value}):setDraft({...draft,spotify_uri:e.target.value})}/></label><label>Apple Music artist ID<input value={(editing||draft).apple_artist_id||''} onChange={e=>editing?setEditing({...editing,apple_artist_id:e.target.value}):setDraft({...draft,apple_artist_id:e.target.value})}/></label><div className="dg-form-actions">{editing&&<button type="button" className="dg-secondary" onClick={()=>setEditing(null)}>Cancel</button>}<button className="dg-button">{editing?'Save artist':'Add artist'}</button></div></form></section><section className="dg-panel"><header><div><h2>Artist roster</h2><p>{rows.filter(row=>row.status!=='archived').length} active · {rows.filter(row=>row.status==='archived').length} archived</p></div></header><div className="dg-settings-list dg-manage-list">{rows.map(row=><div key={row.id} className={row.status==='archived'?'is-inactive':''}><span>{row.name.slice(0,2).toUpperCase()}</span><div><b>{row.name}</b><small>{row.releases}</small></div><em>{row.status}</em><div className="dg-row-actions"><button onClick={()=>setEditing({...row})}>Edit</button><button onClick={()=>toggle(row)}>{row.status==='archived'?'Restore':'Archive'}</button></div></div>)}</div></section></div></>;
}

function DemoSettings() {
  const [created,setCreated]=useState(false);
  return <><div className="dg-preview-note"><span>Demo account</span><p>Invitation creation is simulated here and never sends email or creates a live user.</p></div><DemoHeader eyebrow="ADMIN SETTINGS" title="Team and access" description="Invite staff or artists, assign operational roles, and control portal access."/><div className="dg-demo-two dg-live-settings"><section className="dg-panel dg-demo-brand"><h2>Invite a portal user</h2><p>Staff use <b>/admin</b>; artists use <b>/login</b>.</p><label>Name<input defaultValue="Jordan Lee"/></label><label>Email<input defaultValue="jordan@example.com"/></label><label>Account type<select defaultValue="staff"><optgroup label="Artist accounts"><option value="artist">Artist</option><option value="label_client">Label client</option></optgroup><optgroup label="Staff accounts"><option value="staff">Staff — release operations</option><option value="reviewer">Reviewer — approvals</option><option value="support">Support — read access</option><option value="finance">Finance — statements</option><option value="admin">Admin — full portal management</option></optgroup></select></label><button className="dg-button" onClick={()=>setCreated(true)}><UserPlus/>Create invitation</button>{created&&<label>One-time invitation link<textarea readOnly rows="3" value={`${window.location.origin}/signup?invite=demo_invitation_token`}/></label>}</section><section className="dg-panel"><header><div><h2>Team access</h2><p>4 active users · 1 pending</p></div></header><div className="dg-settings-list">{[['Maya Chen','maya@northline.example','owner'],['Evan Ross','evan@northline.example','reviewer'],['Sam Taylor','sam@northline.example','staff'],['Arden Vale','arden@northline.example','artist']].map(([name,email,role])=><div key={email}><span>{name.slice(0,2).toUpperCase()}</span><div><b>{name}</b><small>{email}</small></div><em>{role}</em></div>)}</div></section></div></>;
}

function DemoAccount() {
  const [demoBrandSaved,setDemoBrandSaved]=useState(false);
  const nav=useNavigate(); const wildcard=useParams()['*']||''; const view=wildcard.split('/')[0]||'overview';
  if(view==='artist') return <DemoArtistAccount path={wildcard.slice('artist'.length)}/>;
  if(!wildcard||view==='overview') return <WorkspaceOverview session={demoSession} releases={demoReleases} preview basePath="/demo" onLogout={()=>nav('/')}/>;
  if(wildcard==='releases/new') return <Navigate to="/demo/artist/releases/new" replace/>;
  const selectedRelease=wildcard.startsWith('releases/')?demoReleases.find(item=>item.id===wildcard.split('/')[1]):null;
  if(selectedRelease) return <WorkspaceShell {...demoSession} basePath="/demo" active="releases" demo onLogout={()=>nav('/')}><div className="dg-preview-note"><span>Demo account</span><p>Representative data only. Changes remain inside this demonstration.</p></div><DemoLabelReleaseDetail release={selectedRelease}/></WorkspaceShell>;
  if(view==='settings') return <WorkspaceShell {...demoSession} basePath="/demo" active="settings" demo onLogout={()=>nav('/')}><DemoSettings/><DemoSignupToggle/><DemoActivity/></WorkspaceShell>;
  if(view==='p') return <PresavePublic demo/>;
  if(view==='payment-required') return <PaymentRequired demo session={{...demoSession,payment_required:'first_payment',tenant:{company_name:'Northline Music',portal_plan:'pro'},billing_prices:{monthly:{portal:19900,api:null},annual:{portal:199000,api:null}},plan_options:demoPlanOptions}}/>;
  if(view==='presaves') return <WorkspaceShell {...demoSession} basePath="/demo" active="presaves" demo onLogout={()=>nav('/')}><div className="dg-preview-note"><span>Demo account</span><p>Representative data only. Fan lists here are samples.</p></div><DemoPresaves/></WorkspaceShell>;
  if(view==='bulk-upload') return <WorkspaceShell {...demoSession} basePath="/demo" active="bulk" demo onLogout={()=>nav('/')}><DemoBulkUpload/></WorkspaceShell>;
  if(view==='analytics') return <WorkspaceShell {...demoSession} basePath="/demo" active="analytics" demo onLogout={()=>nav('/')}><div className="dg-preview-note"><span>Demo account</span><p>Representative data only.</p></div><DemoAnalytics/></WorkspaceShell>;
  if(view==='earnings'||view==='billing') return <WorkspaceShell {...demoSession} basePath="/demo" active={view} demo onLogout={()=>nav('/')}><div className="dg-preview-note"><span>Demo account</span><p>Representative data only. Payments and payouts are never processed here.</p></div>{view==='earnings'?<DemoEarnings/>:<DemoBilling/>}</WorkspaceShell>;
  if(view==='catalog'||view==='branding') return <WorkspaceShell {...demoSession} basePath="/demo" active={view} demo onLogout={()=>nav('/')}><div className="dg-preview-note"><span>Demo account</span><p>Representative data only. Changes remain inside this demonstration.</p></div>{view==='catalog'?<DemoCatalog/>:<DemoBranding/>}</WorkspaceShell>;
  const page = view==='releases' ? <DemoReleases/> : view==='artists' ? <DemoArtists/> : view==='catalog' ? <><DemoHeader eyebrow="CANONICAL CATALOG" title="Catalog" description="One source of truth for releases, tracks, artists, and identifiers."/><div className="dg-kpis"><article><span>Releases</span><b>6</b><small>4 delivered or live</small></article><article><span>Tracks</span><b>18</b><small>17 identifiers assigned</small></article><article><span>Artists</span><b>6</b><small>5 verified</small></article><article><span>Territories</span><b>Worldwide</b><small>Default availability</small></article></div><DemoReleases/></> : view==='delivery' ? <><DemoHeader eyebrow="DELIVERY NETWORK" title="Delivery" description="Track submissions, store status, rejections, and retry state."/><div className="dg-demo-card-grid">{[['Spotify','4 live · 1 queued','Operational'],['Apple Music','4 live · 1 preflight','Operational'],['Amazon Music','4 live · 1 queued','Operational'],['YouTube Music','3 live · 1 needs action','Attention'],['TikTok','4 live · 1 queued','Operational'],['Deezer','4 live · 1 queued','Operational']].map(([store,detail,status])=><article className="dg-panel dg-demo-store" key={store}><RadioTower/><div><h2>{store}</h2><p>{detail}</p></div><span className={status==='Attention'?'warn':''}>{status}</span></article>)}</div></> : view==='api' ? <><DemoHeader eyebrow="DEVELOPER TOOLS" title="API & webhooks" description="Connect catalog operations to your own product and internal systems." action={<Link className="dg-button" to="/apply?product=api"><Plus/>Apply for API access</Link>}/><div className="dg-demo-two"><section className="dg-panel dg-demo-code-panel"><header><div><h2>Test environment</h2><p>Safe for validation and workflow development</p></div><b className="dg-pill green">Healthy</b></header><div><label>API key</label><code>dg_test_••••••••••••7K2M</code><p>60 requests/min · 24,918 requests remaining</p></div></section><section className="dg-panel dg-health"><header><div><h2>Webhook delivery</h2><p>Illustrative events</p></div><b className="dg-pill green">Example</b></header>{[['release.moderation.completed','Delivered'],['delivery.status.changed','Delivered']].map(([event,status])=><div key={event}><i/><span><b>{event}</b><small>{status}</small></span></div>)}</section></div></> : <><DemoHeader eyebrow="WHITE-LABEL SETTINGS" title="Branding & domains" description="Control the identity artists and staff see across the portal."/><div className="dg-demo-two"><section className="dg-panel dg-demo-brand"><h2>Portal identity</h2><label>Portal name<input defaultValue="Northline Distribution"/></label><label>Primary color<input type="color" defaultValue="#6b59cf"/></label><label>Support email<input defaultValue="support@northlinemusic.example"/></label><button className="dg-button" onClick={()=>setDemoBrandSaved(true)}>Save demo settings</button>{demoBrandSaved&&<div className="dg-notice" role="status">Demo settings saved for this view.</div>}</section><section className="dg-panel dg-health"><header><div><h2>Domain readiness</h2><p>portal.northlinemusic.example</p></div><b className="dg-pill green">Verified</b></header>{[['DNS','Connected'],['SSL certificate','Active'],['SPF','Verified'],['DKIM','Verified']].map(([name,status])=><div key={name}><i/><span><b>{name}</b><small>{status}</small></span></div>)}</section></div></>;
  return <WorkspaceShell {...demoSession} basePath="/demo" active={view} demo onLogout={()=>nav('/')}><div className="dg-preview-note"><span>Demo account</span><p>Representative data only. Changes remain inside this local demonstration.</p></div>{page}</WorkspaceShell>;
}

function ReleaseEditor() {
  const {id}=useParams(); const nav=useNavigate(); const location=useLocation();
  const basePath=location.pathname.startsWith('/admin/workspace')?'/admin/workspace':'/workspace';
  const [session,setSession]=useState(); const [release,setRelease]=useState(); const [error,setError]=useState('');
  const load=useCallback(async()=>{
    const me=await dg.getMe(); setSession(me.data);
    if(id!=='new') { const response=await dg.distroGridApi.get(`/releases/${id}`); setRelease(response.data); }
  },[id]);
  useEffect(()=>{load().catch(err=>setError(err.response?.data?.detail||'Could not load this release.'))},[load]);
  const decide=async decision=>{
    const reason=window.prompt(decision==='approve'?'Optional approval note':'Explain your decision to the artist');
    if(reason===null||(decision!=='approve'&&!reason.trim()))return;
    try { await dg.decideRelease(id,{decision,reason}); nav(`${basePath}/releases`); }
    catch(err){setError(err.response?.data?.detail||'Could not save the decision.');}
  };
  if(error&&!session)return <div className="dg-notice" role="alert">{error}</div>;
  if(!session||(id!=='new'&&!release))return <div className="dg-loading"><div/></div>;
  const artist=isArtistAccount(session.user);
  if(id==='new'&&!canCreateRelease(session.user))return <Navigate to={`${basePath}/releases`} replace/>;
  if(artist&&(id==='new'||(release.status==='draft'&&['draft','changes_requested'].includes(release.distrogrid_label_status)))) {
    return <SharedReleaseUpload key={id} session={session} releaseId={id==='new'?null:id} basePath={basePath} refreshSession={load}/>;
  }
  const canApprove=tenantCan(session.user,'releases:approve')&&release.distrogrid_label_status==='submitted';
  return <WorkspaceShell {...session} basePath={basePath} active="releases" onLogout={()=>dg.logout().then(()=>nav('/login'))}>
    <DemoHeader eyebrow="RELEASE DETAILS" title={release.title||'Untitled release'} description={`Label: ${statusLabel(release.distrogrid_label_status,'')} · Review: ${release.moderation_status||'Not started'} · Delivery: ${release.delivery_status||'Not submitted'}`}/>
    {error&&<div className="dg-notice" role="alert">{error}</div>}
    <section className="dg-panel dg-label-track-review"><h2>Release metadata and assets</h2>
      <div className="dg-review-grid">{[['Primary artists',(release.primary_artists||[]).join(', ')],['Label',release.label_name],['Release date',release.release_date],['Genre',release.genre],['Language',release.language],['UPC',release.upc||'Assigned on delivery'],['Rights',release.rights_certified?'Certified':'Missing']].map(([label,value])=><div key={label}><small>{label}</small><b>{value||'Missing'}</b></div>)}</div>
      {release.artwork_path&&<img alt={`Artwork for ${release.title}`} src={`${dg.distroGridApi.defaults.baseURL}/releases/${id}/artwork`} style={{width:200,marginTop:24}}/>}
      {(release.tracks||[]).map((track,index)=><div key={track.id||index} className="dg-review-grid"><div><small>TRACK {index+1}</small><b>{track.title}</b><p>ISRC: {track.isrc||'Assigned on delivery'}</p><p>{(track.credits||[]).map(credit=>`${credit.name} (${credit.role})`).join('; ')}</p>{track.audio_path&&<audio controls preload="none" src={`${dg.distroGridApi.defaults.baseURL}/releases/${id}/tracks/${index+1}/audio`}/>}</div></div>)}
      {release.distrogrid_label_reason&&<p>Label feedback: {release.distrogrid_label_reason}</p>}
    </section>
    {artist&&(session.entitlements?.portal_features||[]).includes('content_id')&&tenantCan(session.user,'content_id:request')&&<ContentIdPanel release={release} onSaved={()=>load()}/>}
    {canApprove&&<section className="dg-panel dg-review-decision"><ShieldCheck/><div><h2>Label decision</h2><p>Approve for TRB quality review or send feedback to the artist.</p></div><button className="dg-secondary" onClick={()=>decide('request_changes')}>Request changes</button><button className="dg-secondary" onClick={()=>decide('reject')}>Reject release</button><button className="dg-button" onClick={()=>decide('approve')}>Approve release</button></section>}
    <Link className="dg-secondary" to={`${basePath}/releases`}>Return to releases</Link>
  </WorkspaceShell>;
}

function SharedReleaseUpload({session,releaseId,basePath,refreshSession}) {
  const nav=useNavigate();
  const brand=session.tenant.branding?.brand_name||session.tenant.company_name;
  const Shell=useCallback(({children})=><WorkspaceShell {...session} basePath={basePath} active="releases" onLogout={()=>dg.logout().then(()=>nav('/login'))}><div className="dg-trb-uploader">{children}</div></WorkspaceShell>,[session,basePath,nav]);
  const runtime=useMemo(()=>({
    auth:{user:{...session.user,role:'uploader',plan:'label',has_paid_subscription:true,label_name:brand,apple_motion_artwork_enabled:!!session.user.apple_motion_artwork_enabled,bulk_upload_enabled:false},refreshUser:refreshSession},
    releaseId,Shell,brandName:brand,releasesAPI:trbUploaderAPI,paymentsAPI:trbUploaderPaymentsAPI,
    mapPath:path=>['/music','/overview'].includes(path)?`${basePath}/releases`:path,
    termsPath:'https://therecordbase.com/terms',asapReleaseIncluded:false,
  }),[session,releaseId,Shell,brand,refreshSession,basePath]);
  return <Upload runtime={runtime}/>;
}

function WorkspaceGate({children,staff=false}) {
  const [session,setSession]=useState(); const [checked,setChecked]=useState(false);
  useEffect(()=>{let active=true;dg.getMe().then(({data})=>{if(active)setSession(data)}).catch(()=>{if(active)setSession(null)}).finally(()=>{if(active)setChecked(true)});return()=>{active=false}},[]);
  if(!checked)return <div className="dg-loading"><div/></div>;
  if(!session)return <Navigate to={staff?'/admin':'/login'} replace/>;
  if(staff&&isArtistAccount(session.user))return <Navigate to="/workspace" replace/>;
  if(session.payment_required)return <PaymentRequired session={session}/>;
  return children;
}

// API documentation is for label staff and prospects. Signed-in artist accounts are sent back to their workspace.
function DocsGate({children}) {
  const [state,setState]=useState('checking');
  useEffect(()=>{let active=true;dg.getMe().then(({data})=>{if(active)setState(isArtistAccount(data?.user)?'artist':'ok')}).catch(()=>{if(active)setState('ok')});return()=>{active=false}},[]);
  if(state==='checking')return <div className="dg-loading"><div/></div>;
  if(state==='artist')return <Navigate to="/workspace" replace/>;
  return children;
}

export default function DistroGridApp({ initialPortalContext = null, portalSlug = null }) {
  const location = useLocation();
  const [portalContext, setPortalContext] = useState(initialPortalContext);
  const [portalLoading, setPortalLoading] = useState(!initialPortalContext && !window.location.hostname.toLowerCase().endsWith('therecordbase.com') && !window.location.hostname.endsWith('.localhost'));
  useEffect(()=>{
    document.documentElement.classList.add('distrogrid-root');
    if (!initialPortalContext && portalLoading) {
      dg.getPortalContext(window.location.hostname).then(({data})=>setPortalContext(data)).catch(()=>setPortalContext(null)).finally(()=>setPortalLoading(false));
    }
    return()=>document.documentElement.classList.remove('distrogrid-root');
  },[initialPortalContext,portalLoading]);
  useEffect(()=>{
    const branding = portalContext?.branding || {};
    const publicPages = {
      '/': ['DistroGrid — Music distribution infrastructure', 'Run your music distribution business with a branded artist portal, label review, delivery operations, and a versioned API.'],
      '/pricing': ['DistroGrid Pricing — Portal and API plans', 'Compare DistroGrid white-label portal and music distribution API plans, features, and capacity limits.'],
      '/developers': ['DistroGrid API — Build your distribution product', 'Explore DistroGrid API access for releases, assets, delivery, catalog, royalties, and signed webhooks.'],
      '/docs': ['DistroGrid API Documentation', 'Read the public DistroGrid API reference, authentication guide, release workflow, and webhook documentation.'],
    };
    const publicPage = !portalContext && publicPages[location.pathname];
    const title = portalContext ? `${branding.brand_name || portalContext.company_name} — Artist distribution portal` : publicPage?.[0] || 'DistroGrid — Music distribution infrastructure';
    const description = publicPage?.[1] || 'DistroGrid music distribution portal and API.';
    const canonical = publicPage ? `https://distrogrid.therecordbase.com${location.pathname}` : `${window.location.origin}${location.pathname}`;
    const socialImage = 'https://distrogrid.therecordbase.com/distrogrid-og-image.png';
    const setMeta = (selector, attribute, value) => {
      let element = document.head.querySelector(selector);
      if (!element) {
        element = document.createElement(selector.startsWith('link') ? 'link' : 'meta');
        const match = selector.match(/\[([^=]+)="([^"]+)"\]/);
        if (match) element.setAttribute(match[1], match[2]);
        document.head.appendChild(element);
      }
      element.setAttribute(attribute, value);
    };
    document.title = title;
    setMeta('meta[name="description"]', 'content', description);
    setMeta('meta[name="robots"]', 'content', publicPage ? 'index,follow' : 'noindex,follow');
    setMeta('link[rel="canonical"]', 'href', canonical);
    setMeta('meta[property="og:title"]', 'content', title);
    setMeta('meta[property="og:site_name"]', 'content', 'DistroGrid');
    setMeta('meta[property="og:description"]', 'content', description);
    setMeta('meta[property="og:url"]', 'content', canonical);
    setMeta('meta[property="og:image"]', 'content', socialImage);
    setMeta('meta[property="og:image:alt"]', 'content', 'DistroGrid music distribution infrastructure');
    setMeta('meta[name="twitter:title"]', 'content', title);
    setMeta('meta[name="twitter:description"]', 'content', description);
    setMeta('meta[name="twitter:image"]', 'content', socialImage);
    setMeta('meta[name="twitter:image:alt"]', 'content', 'DistroGrid music distribution infrastructure');
    const structuredData = publicPage ? document.createElement('script') : null;
    if (structuredData) {
      structuredData.type = 'application/ld+json';
      structuredData.textContent = JSON.stringify([
        { '@context': 'https://schema.org', '@type': 'Organization', name: 'DistroGrid', url: 'https://distrogrid.therecordbase.com', parentOrganization: { '@type': 'Organization', name: 'The Record Base', url: 'https://therecordbase.com' } },
        { '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'DistroGrid', applicationCategory: 'BusinessApplication', operatingSystem: 'Web', url: canonical, description },
      ]);
      document.head.appendChild(structuredData);
    }
    const portalIcon = branding.favicon_url || branding.logo_url;
    let icon = document.querySelector('link[rel="icon"]');
    const originalIcon = icon?.getAttribute('href');
    const originalType = icon?.getAttribute('type');
    if (portalIcon) {
      if (!icon) {
        icon = document.createElement('link');
        icon.rel = 'icon';
        document.head.appendChild(icon);
      }
      icon.setAttribute('href', portalIcon);
      icon.removeAttribute('type');
      icon.setAttribute('data-distrogrid-favicon', 'true');
    }
    const root = document.documentElement;
    if (branding.primary_color) root.style.setProperty('--dg-violet', branding.primary_color);
    if (branding.accent_color) root.style.setProperty('--dg-mint', branding.accent_color);
    const [bodyFont, headingFont] = {Inter:["'Inter'","'Inter'"],System:['system-ui','system-ui']}[branding.typography] || ["'Manrope'","'Unbounded'"];
    root.style.setProperty('--dg-font-family', bodyFont);
    root.style.setProperty('--dg-heading-family', headingFont);
    return () => {
      structuredData?.remove();
      ['--dg-violet', '--dg-mint', '--dg-font-family', '--dg-heading-family'].forEach(name => root.style.removeProperty(name));
      if (portalIcon && icon) {
        if (originalIcon === undefined) icon.remove();
        else {
          if (originalIcon === null) icon.removeAttribute('href'); else icon.setAttribute('href', originalIcon);
          if (originalType) icon.setAttribute('type', originalType); else icon.removeAttribute('type');
          icon.removeAttribute('data-distrogrid-favicon');
        }
      }
    };
  },[portalContext,location.pathname]);
  if(portalLoading) return <div className="dg-loading"><div/></div>;
  const tenantPortal = Boolean(portalContext);
  return <PortalBrandContext.Provider value={portalContext}><Routes>
    <Route path="/" element={tenantPortal?<Navigate to="/login" replace/>:<Landing/>}/>
    <Route path="/pricing" element={tenantPortal?<Navigate to="/signin" replace/>:<Pricing/>}/>
    <Route path="/docs" element={tenantPortal?<Navigate to="/login" replace/>:<DocsGate><ApiDocs navigation={<PublicNav/>}/></DocsGate>}/>
    <Route path="/developers/docs" element={<Navigate to="/docs" replace/>}/>
    <Route path="/developers" element={tenantPortal?<Navigate to="/signin" replace/>:<DocsGate><Developers/></DocsGate>}/>
    <Route path="/apply" element={tenantPortal?<Navigate to="/signup" replace/>:<Apply/>}/>
    <Route path="/login" element={<TenantLogin audience="artist"/>}/>
    <Route path="/signin" element={<Navigate to={tenantPortal?'/login':'/admin'} replace/>}/>
    <Route path="/admin" element={<TenantLogin audience="staff"/>}/>
    <Route path="/admin/signin" element={<TenantLogin audience="staff"/>}/>
    <Route path="/signup" element={<PortalSignup/>}/>
    <Route path="/forgot-password" element={<ForgotPortalPassword/>}/>
    <Route path="/reset-password" element={<ResetPortalPassword/>}/>
    <Route path="/workspace" element={<WorkspaceGate><Workspace/></WorkspaceGate>}/>
    <Route path="/admin/workspace" element={<WorkspaceGate staff><Workspace/></WorkspaceGate>}/>
    <Route path="/demo/*" element={<DemoAccount/>}/>
    <Route path="/preview/dashboard" element={<Navigate to="/demo" replace/>}/>
    <Route path="/workspace/releases" element={<WorkspaceGate><WorkspaceReleases/></WorkspaceGate>}/>
    <Route path="/workspace/releases/:id" element={<WorkspaceGate><ReleaseEditor/></WorkspaceGate>}/>
    <Route path="/workspace/artists" element={<WorkspaceGate><WorkspaceArtists/></WorkspaceGate>}/>
    <Route path="/workspace/catalog" element={<WorkspaceGate><WorkspaceOperations type="catalog"/></WorkspaceGate>}/>
    <Route path="/workspace/delivery" element={<WorkspaceGate><WorkspaceOperations type="delivery"/></WorkspaceGate>}/>
    <Route path="/workspace/settings" element={<WorkspaceGate><WorkspaceSettings/></WorkspaceGate>}/>
    <Route path="/workspace/earnings" element={<WorkspaceGate><WorkspaceEarnings/></WorkspaceGate>}/>
    <Route path="/workspace/analytics" element={<WorkspaceGate><WorkspaceAnalytics/></WorkspaceGate>}/>
    <Route path="/workspace/presaves" element={<WorkspaceGate><WorkspacePresaves/></WorkspaceGate>}/>
    <Route path="/admin/workspace/presaves" element={<WorkspaceGate staff><WorkspacePresaves/></WorkspaceGate>}/>
    <Route path="/admin/workspace/bulk-upload" element={<WorkspaceGate staff><WorkspaceBulkUpload/></WorkspaceGate>}/>
    <Route path="/workspace/bulk-upload" element={<Navigate to="/admin/workspace/bulk-upload" replace/>}/>
    <Route path="/p/:slug" element={<PresavePublic/>}/>
    <Route path="/admin/workspace/analytics" element={<WorkspaceGate staff><WorkspaceAnalytics/></WorkspaceGate>}/>
    <Route path="/admin/workspace/earnings" element={<WorkspaceGate staff><WorkspaceEarnings/></WorkspaceGate>}/>
    <Route path="/admin/workspace/billing" element={<WorkspaceGate staff><WorkspaceBilling/></WorkspaceGate>}/>
    <Route path="/workspace/billing" element={<Navigate to="/admin/workspace/billing" replace/>}/>
    <Route path="/admin/workspace/releases" element={<WorkspaceGate staff><WorkspaceReleases/></WorkspaceGate>}/>
    <Route path="/admin/workspace/releases/:id" element={<WorkspaceGate staff><ReleaseEditor/></WorkspaceGate>}/>
    <Route path="/admin/workspace/artists" element={<WorkspaceGate staff><WorkspaceArtists/></WorkspaceGate>}/>
    <Route path="/admin/workspace/catalog" element={<WorkspaceGate staff><WorkspaceOperations type="catalog"/></WorkspaceGate>}/>
    <Route path="/admin/workspace/delivery" element={<WorkspaceGate staff><WorkspaceOperations type="delivery"/></WorkspaceGate>}/>
    <Route path="/admin/workspace/settings" element={<WorkspaceGate staff><WorkspaceSettings/></WorkspaceGate>}/>
    <Route path="/admin/workspace/send-email" element={<WorkspaceGate staff><WorkspaceSendEmail/></WorkspaceGate>}/>
    <Route path="/admin/workspace/branding" element={<WorkspaceGate staff><WorkspaceBranding/></WorkspaceGate>}/>
    <Route path="/admin/workspace/api" element={<WorkspaceGate staff><WorkspaceApi/></WorkspaceGate>}/>
    <Route path="*" element={<Navigate to={tenantPortal?'/signin':'/'} replace/>}/>
  </Routes></PortalBrandContext.Provider>;
}

/* ------------------------------------------------------------------------ */
/* Earnings, statements, reporting, billing and account tools.              */
/* ------------------------------------------------------------------------ */
const money = cents => ((Number(cents) || 0) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const shortDate = value => value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
const workspaceBase = pathname => pathname.startsWith('/admin/workspace') ? '/admin/workspace' : '/workspace';
const errorText = (err, fallback) => { const detail = err?.response?.data?.detail; return typeof detail === 'string' ? detail : fallback; };

function useWorkspaceSession() {
  const [session, setSession] = useState(); const [failed, setFailed] = useState(false);
  const reload = useCallback(() => dg.getMe().then(({ data }) => setSession(data)).catch(() => setFailed(true)), []);
  useEffect(() => { reload(); }, [reload]);
  return { session, failed, reload };
}

function Kpi({ label, value, note, icon: Icon = Activity }) {
  return <article><span>{label}</span><b>{value}</b>{note && <small><Icon /> {note}</small>}</article>;
}

function downloadDemoStatement(statement) {
  const rows = [['period', 'release', 'store', 'streams', 'gross_usd', 'net_usd'], ...statement.lines.map(line => [statement.period, line.release_title, line.platform, line.stream_count, (line.gross_cents / 100).toFixed(2), (line.amount_cents / 100).toFixed(2)])];
  const url = URL.createObjectURL(new Blob([rows.map(row => row.join(',')).join('\n')], { type: 'text/csv' }));
  const a = document.createElement('a'); a.href = url; a.download = `statement-${statement.period.replace(/\s+/g, '-').toLowerCase()}-demo.csv`; a.click(); URL.revokeObjectURL(url);
}

function StatementsPanel({ statements, artistNames = {}, label = false, demo = false }) {
  if (!statements.length) return <section className="dg-panel"><header><div><h2>Statements</h2><p>One statement per reporting period</p></div></header><div className="dg-empty"><FileAudio2 /><b>No statements yet</b><p>Statements appear after TRB imports the first store report that includes {label ? 'your catalog' : 'your releases'}.</p></div></section>;
  return <section className="dg-panel dg-statements"><header><div><h2>Statements</h2><p>Store royalties by reporting period, after The Record Base fee</p></div></header>
    {statements.map(statement => <details key={statement.period}><summary><span><b>{statement.period}</b><small>{statement.streams.toLocaleString()} streams · {statement.lines.length} line{statement.lines.length === 1 ? '' : 's'}</small></span><span className="dg-statement-totals"><small>Gross {money(statement.gross_cents)}</small><small>Fee {money(statement.fee_cents)}</small><b>{money(statement.net_cents)}</b></span><a className="dg-secondary small" href={demo ? '#' : dg.statementCsvUrl(statement.period)} onClick={event => { event.stopPropagation(); if (demo) { event.preventDefault(); downloadDemoStatement(statement); } }}>CSV</a></summary>
      <div className="dg-table-scroll"><table className="dg-table"><thead><tr><th>Release</th>{label && <th>Artist</th>}<th>Store</th><th>Streams</th><th>Gross</th><th>Net</th></tr></thead><tbody>{statement.lines.map((line, index) => <tr key={`${line.release_id}-${index}`}><td>{line.release_title || 'Release'}</td>{label && <td>{artistNames[line.beneficiary_user_id] || 'Artist'}</td>}<td>{line.platform || 'All stores'}</td><td>{Number(line.stream_count || 0).toLocaleString()}</td><td>{money(line.gross_cents)}</td><td>{money(line.amount_cents)}</td></tr>)}</tbody></table></div>
    </details>)}
  </section>;
}

function ReportingPanel({ reporting }) {
  if (!reporting) return null;
  return <section className="dg-panel"><header><div><h2>Release reporting</h2><p>{reporting.reporting}</p></div><b className="dg-pill">{reporting.total_streams.toLocaleString()} streams</b></header>
    {reporting.data.length ? <div className="dg-table-scroll"><table className="dg-table"><thead><tr><th>Release</th><th>Status</th><th>Streams</th><th>Store revenue</th></tr></thead><tbody>{reporting.data.map(row => <tr key={row.release_id}><td><b>{row.title}</b><small>{row.primary_artists.join(', ')}</small></td><td><span className="dg-pill">{statusLabel(row.status, 'draft')}</span></td><td>{row.streams.toLocaleString()}</td><td>{money(Math.round(row.revenue * 100))}</td></tr>)}</tbody></table></div>
      : <div className="dg-empty"><BarChart3 /><b>No reporting yet</b><p>Streams and revenue appear once releases are live and stores report.</p></div>}
  </section>;
}

function PayoutPanel({ summary, onRequested }) {
  const [amount, setAmount] = useState(''); const [method, setMethod] = useState(''); const [state, setState] = useState({ busy: false, message: '', error: '' });
  const available = summary.available_cents || 0;
  const submit = async event => {
    event.preventDefault(); const cents = Math.round(Number(amount) * 100);
    if (!cents || cents < 1) return setState({ busy: false, message: '', error: 'Enter an amount to withdraw.' });
    setState({ busy: true, message: '', error: '' });
    try { await dg.requestPayout({ amount_cents: cents, payout_method: method }); setAmount(''); setState({ busy: false, message: 'Payout requested. You will see it marked paid here once it is sent.', error: '' }); onRequested(); }
    catch (err) { setState({ busy: false, message: '', error: errorText(err, 'Could not request this payout.') }); }
  };
  return <section className="dg-panel dg-demo-brand"><h2>Withdraw earnings</h2><p className="dg-muted">Available now: <b>{money(available)}</b></p>
    <form className="dg-stack-form" onSubmit={submit}><label>Amount (USD)<input inputMode="decimal" placeholder="0.00" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} /></label><label>Send payment to <small>PayPal email, or how your label pays you</small><input required maxLength={200} placeholder="PayPal: you@example.com" value={method} onChange={e => setMethod(e.target.value)} /></label>{state.error && <p className="dg-error">{state.error}</p>}{state.message && <div className="dg-notice">{state.message}</div>}<button className="dg-button" disabled={state.busy || available < 1}>{state.busy ? 'Requesting…' : 'Request payout'} <ArrowRight /></button><button type="button" className="dg-link-inline" onClick={() => setAmount((available / 100).toFixed(2))} disabled={available < 1}>Withdraw full balance</button></form>
    {!!summary.payout_requests?.length && <div className="dg-settings-list dg-payout-history">{summary.payout_requests.map(row => <div key={row.id}><span>$</span><div><b>{money(row.amount_cents)}</b><small>{shortDate(row.created_at)}{row.payout_method ? ` · ${row.payout_method}` : ''}</small></div><em className={row.status === 'paid' ? 'ok' : row.status === 'rejected' ? 'bad' : ''}>{row.status}</em></div>)}</div>}
  </section>;
}

function WorkspaceEarnings() {
  const nav = useNavigate(); const location = useLocation(); const basePath = workspaceBase(location.pathname);
  const { session, failed } = useWorkspaceSession();
  const [data, setData] = useState(null); const [error, setError] = useState('');
  const artist = isArtistAccount(session?.user);
  const load = useCallback(async () => {
    try {
      const [statements, reporting, bank] = await Promise.all([dg.getStatements(), dg.getReporting(), artist ? dg.getBankSummary() : dg.getOwnerBankSummary()]);
      setData({ statements: statements.data.data || [], fee: statements.data.fee_percent, reporting: reporting.data, bank: bank.data });
    } catch (err) { setError(errorText(err, 'Could not load earnings.')); }
  }, [artist]);
  useEffect(() => { if (session) load(); }, [session, load]);
  if (failed) return <Navigate to="/login" replace />;
  if (!session) return <div className="dg-loading"><div /></div>;
  if (!tenantCan(session.user, 'royalties:view')) return <Navigate to={basePath} replace />;
  const fee = data?.fee ?? 7.5;
  const royalties = (data?.bank?.entries || []).filter(row => row.kind === 'royalty');
  const lifetime = artist ? royalties.reduce((sum, row) => sum + (row.amount_cents || 0), 0) : data?.bank?.beneficiaries?.reduce((sum, row) => sum + row.entries.filter(item => item.kind === 'royalty').reduce((total, item) => total + (item.amount_cents || 0), 0), 0) || 0;
  const names = Object.fromEntries((data?.bank?.beneficiaries || []).map(row => [row.user_id, row.name]));
  return <WorkspaceShell {...session} basePath={basePath} active="earnings" onLogout={() => dg.logout().then(() => nav('/'))}>
    <DemoHeader eyebrow={artist ? 'YOUR EARNINGS' : 'ROYALTIES'} title={artist ? 'Earnings' : 'Artist royalties'} description={artist ? `Store royalties from your releases. The Record Base keeps ${fee}% and the rest is credited to you.` : `What each artist on your roster has earned. The Record Base keeps ${fee}% and credits the rest to the artist who submitted the release.`} />
    {error && <div className="dg-notice" role="alert">{error}</div>}
    {!data && !error ? <div className="dg-panel dg-empty"><div className="dg-spinner" /><b>Loading earnings…</b></div> : data && <>
      <div className="dg-kpis">
        {artist ? <><Kpi label="Available to withdraw" value={money(data.bank.available_cents)} note="Cleared earnings" icon={CheckCircle2} /><Kpi label="Requested" value={money(data.bank.reserved_cents - data.bank.paid_cents > 0 ? data.bank.reserved_cents - data.bank.paid_cents : 0)} note="Waiting to be paid" icon={CircleAlert} /><Kpi label="Paid out" value={money(data.bank.paid_cents)} note="Sent to you" icon={Check} /><Kpi label="Lifetime earnings" value={money(lifetime)} note="After TRB fee" icon={BarChart3} /></>
          : <><Kpi label="Credited to artists" value={money(lifetime)} note="After TRB fee" icon={BarChart3} /><Kpi label="Available to artists" value={money(data.bank.totals?.available_cents)} note="Not yet requested" icon={CheckCircle2} /><Kpi label="Requested" value={money(Math.max(0, (data.bank.totals?.reserved_cents || 0) - (data.bank.totals?.paid_cents || 0)))} note="Waiting to be paid" icon={CircleAlert} /><Kpi label="Paid out" value={money(data.bank.totals?.paid_cents)} note="Sent by TRB" icon={Check} /></>}
      </div>
      <div className={artist ? 'dg-demo-two dg-live-settings' : ''}>
        <div className="dg-stack">{artist ? null : <section className="dg-panel"><header><div><h2>Artist balances</h2><p>Payouts are requested by each artist and sent by The Record Base</p></div></header>{data.bank.beneficiaries?.length ? <div className="dg-table-scroll"><table className="dg-table"><thead><tr><th>Artist</th><th>Available</th><th>Requested</th><th>Paid out</th></tr></thead><tbody>{data.bank.beneficiaries.map(row => <tr key={row.user_id}><td><b>{row.name}</b></td><td>{money(row.available_cents)}</td><td>{money(Math.max(0, row.reserved_cents - row.paid_cents))}</td><td>{money(row.paid_cents)}</td></tr>)}</tbody></table></div> : <div className="dg-empty"><Users2 /><b>No artist earnings yet</b><p>Balances appear after the first store report is imported.</p></div>}</section>}
          <StatementsPanel statements={data.statements} artistNames={names} label={!artist} /><ReportingPanel reporting={data.reporting} /></div>
        {artist && <PayoutPanel summary={data.bank} onRequested={load} />}
      </div>
    </>}
  </WorkspaceShell>;
}

const PLAN_NAME = (product, key) => key ? `${(product === 'portal' ? fallbackPlans.portal : fallbackPlans.api)[key]?.name || key}${product === 'portal' ? ' portal' : ''}` : null;

const demoPlanOptions = ['starter', 'pro', 'scale'].map(key => ({ key, name: fallbackPlans.portal[key]?.name || key, prices: { monthly: (fallbackPlans.portal[key]?.monthly || 0) * 100, annual: (fallbackPlans.portal[key]?.annual || 0) * 100 }, limits: { artists: fallbackPlans.portal[key]?.artists ?? null, staff: fallbackPlans.portal[key]?.staff ?? null, releases_per_year: fallbackPlans.portal[key]?.submissions ?? null } }));
const planLimit = value => value == null ? 'Unlimited' : Number(value).toLocaleString('en-US');

function PlanChangePanel({ billing, onChanged, demo = false }) {
  const currentPlan = billing.portal_plan; const currentCycle = billing.billing_cycle || 'monthly';
  const subscribed = ['active', 'trialing'].includes(billing.subscription_status) && !!billing.stripe_subscription_id;
  const [cycle, setCycle] = useState(currentCycle); const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => { setCycle(billing.billing_cycle || 'monthly'); }, [billing.billing_cycle]);
  const options = billing.plan_options || []; const usage = billing.usage || {};
  const yearly = (key, c) => { const option = options.find(row => row.key === key); const cents = option?.prices?.[c] || 0; return c === 'monthly' ? cents * 12 : cents; };
  const chosen = pick && options.find(row => row.key === pick);
  const upgrade = chosen && yearly(chosen.key, cycle) > yearly(currentPlan, currentCycle);
  const chargeNow = chosen && (upgrade || cycle !== currentCycle);
  const over = chosen ? [['artists', 'active artists', chosen.limits.artists], ['staff', 'staff accounts', chosen.limits.staff], ['releases_this_year', 'releases this year', chosen.limits.releases_per_year]].filter(([key, , limit]) => limit != null && (usage[key] || 0) > limit) : [];
  const confirm = async () => {
    if (demo) { setError('Demo only: a live portal switches the plan in Stripe here.'); return; }
    setBusy(true); setError('');
    try { await dg.changePlan(chosen.key, cycle); setPick(null); await onChanged(`You're now on the ${chosen.name} plan${cycle === 'annual' ? ', billed yearly' : ''}.`); }
    catch (err) { setError(errorText(err, 'Could not change your plan.')); }
    setBusy(false);
  };
  return <section className="dg-panel dg-plan-change"><header><div><h2>Change plan</h2><p>{subscribed ? 'Upgrades are charged now for the rest of this billing period. Downgrades are credited on your next invoice.' : 'Pick the plan you want before you subscribe.'}</p></div>
    <div className="dg-billing-choice"><button type="button" className={cycle === 'monthly' ? 'active' : ''} onClick={() => { setCycle('monthly'); setError(''); }}>Monthly</button><button type="button" className={cycle === 'annual' ? 'active' : ''} onClick={() => { setCycle('annual'); setError(''); }}>Annual · 2 months free</button></div></header>
    <div className="dg-plan-grid">{options.map(option => {
      const current = option.key === currentPlan && cycle === currentCycle;
      return <article key={option.key} className={`${option.key === currentPlan ? 'current' : ''} ${pick === option.key ? 'picked' : ''}`}>
        <div className="dg-plan-top"><b>{option.name}</b>{option.key === currentPlan && <em>{current ? 'Current plan' : `Current · ${currentCycle}`}</em>}</div>
        <div className="dg-plan-price"><b>{money(option.prices[cycle])}</b><span>/{cycle === 'annual' ? 'year' : 'month'}</span></div>
        <ul><li><span>Artists</span><b>{planLimit(option.limits.artists)}</b></li><li><span>Staff</span><b>{planLimit(option.limits.staff)}</b></li><li><span>Releases a year</span><b>{planLimit(option.limits.releases_per_year)}</b></li></ul>
        {current ? <button type="button" className="dg-secondary" disabled>Your plan</button>
          : <button type="button" className={pick === option.key ? 'dg-button' : 'dg-secondary'} disabled={busy} onClick={() => { setPick(option.key); setError(''); }}>{yearly(option.key, cycle) > yearly(currentPlan, currentCycle) ? 'Upgrade' : option.key === currentPlan ? `Switch to ${cycle}` : 'Downgrade'}</button>}
      </article>;
    })}</div>
    <p className="dg-plan-usage">You're using {(usage.artists || 0).toLocaleString()} artists, {(usage.staff || 0).toLocaleString()} staff accounts, and {(usage.releases_this_year || 0).toLocaleString()} releases this year.</p>
    {chosen && <div className={`dg-plan-confirm ${over.length ? 'blocked' : ''}`} role="region" aria-label="Confirm plan change">
      <b>{over.length ? `You can't move to ${chosen.name} yet` : `Switch to ${chosen.name} · ${money(chosen.prices[cycle])}/${cycle === 'annual' ? 'year' : 'month'}?`}</b>
      {over.length ? <p>{chosen.name} allows {over.map(([key, label, limit]) => `${planLimit(limit)} ${label} (you have ${(usage[key] || 0).toLocaleString()})`).join(', ')}. Remove the extras first, then come back.</p>
        : <p>{!subscribed ? 'This is the plan you’ll pay for when you subscribe.' : chargeNow ? 'Your card on file is charged now for the prorated difference. If the payment doesn’t go through, your plan stays the same.' : 'Your new limits apply right away. The unused part of your current plan is credited to your next invoice.'}</p>}
      <div className="dg-form-actions"><button type="button" className="dg-secondary" disabled={busy} onClick={() => setPick(null)}>Never mind</button>{!over.length && <button type="button" className="dg-button" disabled={busy} onClick={confirm}>{busy ? 'Switching…' : `Confirm ${upgrade ? 'upgrade' : 'change'}`}</button>}</div>
    </div>}
    {error && <p className="dg-error dg-pad" role="alert">{error}</p>}
  </section>;
}

function WorkspaceBilling() {
  const nav = useNavigate(); const location = useLocation(); const basePath = workspaceBase(location.pathname);
  const [params] = useSearchParams();
  const { session, failed } = useWorkspaceSession();
  const [billing, setBilling] = useState(null); const [cycle, setCycle] = useState('monthly'); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false); const [cancelReason, setCancelReason] = useState(''); const [notice, setNotice] = useState('');
  const load = useCallback(() => dg.getBilling().then(({ data }) => { setBilling(data); setCycle(data.billing_cycle || 'monthly'); }).catch(err => setError(errorText(err, 'Could not load billing.'))), []);
  useEffect(() => { if (session) load(); }, [session, load]);
  if (failed) return <Navigate to="/admin" replace />;
  if (!session) return <div className="dg-loading"><div /></div>;
  if (isArtistAccount(session.user) || !tenantCan(session.user, 'billing:view')) return <Navigate to={basePath} replace />;
  const go = async action => { setBusy(true); setError(''); try { const { data } = await action(); window.location.assign(data.url); } catch (err) { setError(errorText(err, 'Could not open Stripe.')); setBusy(false); } };
  const change = async (action, done) => { setBusy(true); setError(''); setNotice(''); try { await action(); await load(); setCancelOpen(false); setCancelReason(''); setNotice(done); } catch (err) { setError(errorText(err, 'Could not update your subscription.')); } setBusy(false); };
  const live = ['active', 'trialing', 'past_due', 'unpaid', 'incomplete'].includes(billing?.subscription_status);
  const total = billing ? (billing.prices[cycle].portal || 0) + (billing.prices[cycle].api || 0) : 0;
  const statusText = billing?.billing_exempt ? 'Handled by TRB' : statusLabel(billing?.subscription_status, 'not started');
  return <WorkspaceShell {...session} basePath={basePath} active="billing" onLogout={() => dg.logout().then(() => nav('/'))}>
    <DemoHeader eyebrow="SUBSCRIPTION" title="Billing" description="Your DistroGrid plan, payment method, and invoices. Payments are processed securely by Stripe." />
    {params.get('billing') === 'success' && <div className="dg-notice">Thanks — your subscription is being confirmed by Stripe. This page updates automatically.</div>}
    {params.get('billing') === 'cancelled' && <div className="dg-notice" role="alert">Checkout was cancelled. Nothing was charged.</div>}
    {error && <div className="dg-notice" role="alert">{error}</div>}
    {notice && <div className="dg-notice" role="status">{notice}</div>}
    {!billing ? (!error && <div className="dg-panel dg-empty"><div className="dg-spinner" /><b>Loading billing…</b></div>) : <div className="dg-demo-two dg-live-settings">
      <section className="dg-panel dg-billing-plan"><header><div><h2>Current plan</h2><p>{[PLAN_NAME('portal', billing.portal_plan), PLAN_NAME('api', billing.api_plan)].filter(Boolean).join(' + ') || 'No plan selected'}</p></div><b className={`dg-pill ${billing.subscription_status === 'active' || billing.billing_exempt ? 'green' : ''}`}>{statusText}</b></header>
        <div className="dg-billing-body">
          {billing.billing_exempt ? <p>Billing for this account is arranged directly with The Record Base. Contact your TRB representative for invoices.</p> : live ? <>
            <div className="dg-billing-total"><b>{money(billing.billing_cycle === 'annual' ? (billing.prices?.annual?.portal || 0) + (billing.prices?.annual?.api || 0) : billing.monthly_value_cents)}</b><span>/{billing.billing_cycle === 'annual' ? 'year' : 'month'}</span></div>
            <p>{billing.cancel_at_period_end ? `Cancels on ${shortDate(billing.current_period_end)}.` : `Renews on ${shortDate(billing.current_period_end)}.`}{billing.subscription_status === 'past_due' && ' Your last payment failed — update your card to keep the account in good standing.'}</p>
            {billing.can_manage && <div className="dg-form-actions dg-billing-actions">
              <button className="dg-button" disabled={busy} onClick={() => go(dg.openBillingPortal)}>{busy ? 'Opening Stripe…' : 'Manage billing'} <ArrowRight /></button>
              {billing.cancel_at_period_end ? <button type="button" className="dg-secondary" disabled={busy} onClick={() => change(dg.resumeBilling, 'Your subscription will keep renewing.')}>Keep my subscription</button>
                : !cancelOpen && <button type="button" className="dg-secondary dg-danger-text" disabled={busy} onClick={() => setCancelOpen(true)}>Cancel subscription</button>}
            </div>}
            {cancelOpen && !billing.cancel_at_period_end && <div className="dg-billing-cancel" role="region" aria-label="Cancel subscription">
              <b>Cancel your DistroGrid subscription?</b>
              <p>You won’t be charged again. Your portal stays open until {shortDate(billing.current_period_end)}, then it locks until you subscribe again. Your releases, artists, and data are kept.</p>
              <label>Why are you cancelling? <small>Optional</small><textarea rows="2" maxLength={1000} value={cancelReason} onChange={e => setCancelReason(e.target.value)} /></label>
              <div className="dg-form-actions"><button type="button" className="dg-secondary" disabled={busy} onClick={() => setCancelOpen(false)}>Keep subscription</button><button type="button" className="dg-button dg-danger" disabled={busy} onClick={() => change(() => dg.cancelBilling(cancelReason.trim()), `Cancelled. Your portal stays open until ${shortDate(billing.current_period_end)}.`)}>{busy ? 'Cancelling…' : 'Confirm cancellation'}</button></div>
            </div>}
          </> : <>
            <div className="dg-billing-choice"><button type="button" className={cycle === 'monthly' ? 'active' : ''} onClick={() => setCycle('monthly')}>Monthly</button><button type="button" className={cycle === 'annual' ? 'active' : ''} onClick={() => setCycle('annual')}>Annual · 2 months free</button></div>
            <div className="dg-billing-total"><b>{total ? money(total) : 'Custom'}</b><span>{total ? `/${cycle === 'annual' ? 'year' : 'month'}` : ''}</span></div>
            <ul className="dg-billing-lines">{billing.prices[cycle].portal != null && <li><span>{PLAN_NAME('portal', billing.portal_plan)}</span><b>{money(billing.prices[cycle].portal)}</b></li>}{billing.prices[cycle].api != null && <li><span>{PLAN_NAME('api', billing.api_plan)}</span><b>{money(billing.prices[cycle].api)}</b></li>}</ul>
            {!billing.stripe_ready ? <p>Online payment is being set up. Your TRB representative will send a payment link.</p> : !total ? <p>Enterprise billing is arranged directly with The Record Base.</p> : billing.can_manage ? <button className="dg-button" disabled={busy} onClick={() => go(() => dg.startBillingCheckout(cycle))}>{busy ? 'Opening Stripe…' : 'Subscribe with Stripe'} <ArrowRight /></button> : <p>Ask an owner or admin on your team to start the subscription.</p>}
          </>}
          {billing.sync_error && <p className="dg-error">{billing.sync_error}</p>}
        </div>
      </section>
      {billing.can_manage && billing.can_change_plan && !!billing.plan_options?.length && !['past_due', 'unpaid', 'incomplete'].includes(billing.subscription_status) && <PlanChangePanel billing={billing} onChanged={async message => { await load(); setNotice(message); }} />}
      <section className="dg-panel"><header><div><h2>Invoices</h2><p>Receipts from Stripe</p></div></header>{billing.invoices.length ? <div className="dg-settings-list">{billing.invoices.map(invoice => <div key={invoice.id}><span>DG</span><div><b>{invoice.number || 'Invoice'} · {money(invoice.amount_paid || invoice.amount_due)}</b><small>{shortDate(invoice.created)}</small></div><em className={invoice.status === 'paid' ? 'ok' : ''}>{invoice.status}</em>{invoice.hosted_invoice_url && <a className="dg-link-inline" href={invoice.hosted_invoice_url} target="_blank" rel="noreferrer">View</a>}</div>)}</div> : <div className="dg-empty"><FileAudio2 /><b>No invoices yet</b><p>Invoices appear here after your first payment.</p></div>}</section>
    </div>}
  </WorkspaceShell>;
}

function WorkspaceSendEmail() {
  const nav = useNavigate();
  const [session, setSession] = useState(null);
  const [compose, setCompose] = useState(null);
  const [form, setForm] = useState({ recipient_user_id: '', subject: '', body: '' });
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sendKey, setSendKey] = useState(() => (window.crypto?.randomUUID?.() || `portal-email-${Date.now()}-${Math.random().toString(36).slice(2)}`));

  useEffect(() => {
    dg.getMe().then(({ data }) => {
      setSession(data);
      if (tenantCan(data.user, 'emails:send') && !isArtistAccount(data.user)) {
        return dg.getPortalEmailCompose().then(({ data: details }) => setCompose(details));
      }
    }).catch(error => setMessage(errorText(error, 'Could not load portal email settings.')));
  }, []);

  const send = async event => {
    event.preventDefault();
    setSending(true);
    setMessage('');
    try {
      const { data } = await dg.sendTenantPortalEmail({ ...form, idempotency_key: sendKey });
      setMessage(data.message);
      setForm({ recipient_user_id: '', subject: '', body: '' });
      setSendKey((window.crypto?.randomUUID?.() || `portal-email-${Date.now()}-${Math.random().toString(36).slice(2)}`));
    } catch (error) { setMessage(errorText(error, 'Could not send this portal email.')); }
    finally { setSending(false); }
  };

  if (!session) return message ? <div className="dg-notice">{message}</div> : <div className="dg-loading"><div/></div>;
  if (isArtistAccount(session.user) || !tenantCan(session.user, 'emails:send')) return <Navigate to="/admin/workspace" replace/>;
  return <WorkspaceShell {...session} basePath="/admin/workspace" active="send-email" onLogout={() => dg.logout().then(() => nav('/'))}>
    <DemoHeader eyebrow="PORTAL COMMUNICATIONS" title="Send email" description="Send a one-to-one operational message from your verified portal sender."/>
    {message && <div className="dg-notice" role="status">{message}</div>}
    <section className="dg-panel dg-demo-brand"><h2>Compose operational email</h2>
      <p>Use for release, account, payout or support updates to active portal users.</p>
      {!compose ? <p>Loading sender details…</p> : !compose.ready ? <div className="dg-callout"><CircleAlert/><span>Verify your branded sender before sending.</span>{tenantCan(session.user, 'branding:manage') && <Link to="/admin/workspace/branding">Set up sender</Link>}</div> :
        <form className="dg-stack-form" onSubmit={send}>
          <label>Recipient<select required value={form.recipient_user_id} onChange={event => setForm({ ...form, recipient_user_id: event.target.value })}><option value="">Choose an active portal user</option>{compose.recipients.map(member => <option key={member.id} value={member.id}>{member.name} · {member.email}</option>)}</select></label>
          <label>Subject<input required maxLength={180} value={form.subject} onChange={event => setForm({ ...form, subject: event.target.value })}/></label>
          <label>Message<textarea required rows={9} maxLength={6000} value={form.body} onChange={event => setForm({ ...form, body: event.target.value })}/></label>
          <small>Sending from {compose.from_email}. Messages are logged for your tenant.</small>
          <button className="dg-button" disabled={sending}><Send/>{sending ? 'Sending…' : 'Send email'}</button>
        </form>}
    </section>
  </WorkspaceShell>;
}

function EmailIdentityPanel() {
  const [identity, setIdentity] = useState(null); const [form, setForm] = useState({ from_email: '', reply_to_email: '', resend_api_key: '' }); const [state, setState] = useState({ busy: false, message: '', error: '' });
  const load = useCallback(() => dg.getEmailIdentity().then(({ data }) => { setIdentity(data); setForm(current => ({ ...current, from_email: data.from_email || '', reply_to_email: data.reply_to_email || '' })); }).catch(() => setIdentity({ configured: false })), []);
  useEffect(() => { load(); }, [load]);
  const save = async event => { event.preventDefault(); setState({ busy: true, message: '', error: '' }); try { await dg.saveEmailIdentity({ ...form, reply_to_email: form.reply_to_email || null }); setForm(current => ({ ...current, resend_api_key: '' })); await load(); setState({ busy: false, message: 'Sender saved. Verify it to start sending branded email.', error: '' }); } catch (err) { setState({ busy: false, message: '', error: errorText(err, 'Could not save this sender.') }); } };
  const verify = async () => { setState({ busy: true, message: '', error: '' }); try { const { data } = await dg.verifyEmailIdentity(); await load(); setState({ busy: false, message: data.message, error: '' }); } catch (err) { setState({ busy: false, message: '', error: errorText(err, 'Could not verify this sender.') }); } };
  const verified = identity?.verification?.status === 'verified';
  return <section className="dg-panel dg-demo-brand"><header className="dg-inline-head"><h2>Branded email</h2><b className={`dg-pill ${verified ? 'green' : ''}`}>{verified ? 'Verified' : identity?.configured ? 'Needs verification' : 'Not set up'}</b></header>
    <p className="dg-muted">Invitations, password resets, and release updates are sent from your own domain through your Resend account. Until then, TRB sends them for you.</p>
    <form className="dg-stack-form" onSubmit={save}><label>From email<input type="email" required placeholder="releases@yourlabel.com" value={form.from_email} onChange={e => setForm({ ...form, from_email: e.target.value })} /></label><label>Reply-to email <small>Optional</small><input type="email" value={form.reply_to_email} onChange={e => setForm({ ...form, reply_to_email: e.target.value })} /></label><label>Resend API key <small>{identity?.api_key_suffix ? `Saved key ends in ${identity.api_key_suffix}. Enter a new key to replace it.` : 'Stored encrypted; never shown again'}</small><input type="password" autoComplete="off" required={!identity?.configured} minLength={12} placeholder="re_…" value={form.resend_api_key} onChange={e => setForm({ ...form, resend_api_key: e.target.value })} /></label>
      {state.error && <p className="dg-error">{state.error}</p>}{state.message && <div className="dg-notice">{state.message}</div>}
      <div className="dg-form-actions">{identity?.configured && <button type="button" className="dg-secondary" disabled={state.busy} onClick={verify}>Check verification</button>}<button className="dg-button" disabled={state.busy || (!form.resend_api_key && identity?.configured)}>{state.busy ? 'Saving…' : 'Save sender'}</button></div></form>
  </section>;
}

function ContentIdPanel({ release, onSaved }) {
  const current = release.distrogrid_content_id || {};
  const [requested, setRequested] = useState(current.status === 'requested'); const [certified, setCertified] = useState(!!current.rights_certified); const [notes, setNotes] = useState(current.notes || ''); const [state, setState] = useState({ busy: false, message: '', error: '' });
  const save = async event => { event.preventDefault(); setState({ busy: true, message: '', error: '' }); try { await dg.updateContentId(release.id, { requested, rights_certified: certified, notes }); setState({ busy: false, message: requested ? 'Content ID requested. Your label and TRB review rights before anything is claimed.' : 'Content ID request removed.', error: '' }); onSaved(); } catch (err) { setState({ busy: false, message: '', error: errorText(err, 'Could not save the Content ID request.') }); } };
  return <section className="dg-panel dg-demo-brand"><header className="dg-inline-head"><h2>YouTube Content ID</h2><b className={`dg-pill ${current.status === 'requested' ? 'green' : ''}`}>{current.status === 'requested' ? 'Requested' : 'Not requested'}</b></header>
    <p className="dg-muted">Monetize uploads of this release on YouTube. Only request it for audio you fully own, with no uncleared samples or loops.</p>
    <form className="dg-stack-form" onSubmit={save}><label className="dg-rights-check"><input type="checkbox" checked={requested} onChange={e => setRequested(e.target.checked)} /><span><b>Request Content ID for this release</b><small>Applied after label approval and rights review.</small></span></label>{requested && <><label className="dg-rights-check"><input type="checkbox" checked={certified} onChange={e => setCertified(e.target.checked)} /><span><b>I control all audio and visual rights</b><small>Required for Content ID.</small></span></label><label>Notes for reviewers <small>Optional</small><textarea rows="3" maxLength={1000} value={notes} onChange={e => setNotes(e.target.value)} /></label></>}
      {state.error && <p className="dg-error">{state.error}</p>}{state.message && <div className="dg-notice">{state.message}</div>}<button className="dg-button" disabled={state.busy || (requested && !certified)}>{state.busy ? 'Saving…' : 'Save Content ID choice'}</button></form>
  </section>;
}

function ExistingCatalogPanel({ onLinked }) {
  const [preview, setPreview] = useState(null); const [selected, setSelected] = useState([]); const [state, setState] = useState({ busy: false, message: '', error: '' });
  const load = async () => { setState({ busy: true, message: '', error: '' }); try { const { data } = await dg.previewCatalogTransfer(); setPreview(data); setState({ busy: false, message: '', error: '' }); } catch (err) { setState({ busy: false, message: '', error: errorText(err, 'Could not look up your TRB catalog.') }); } };
  const link = async () => { if (!selected.length) return; if (!window.confirm(`Link ${selected.length} release${selected.length === 1 ? '' : 's'} from your TRB account to this portal? They will appear here with their existing delivery history.`)) return; setState({ busy: true, message: '', error: '' }); try { const { data } = await dg.importCatalogTransfer(selected); setSelected([]); await load(); setState({ busy: false, message: data.message, error: '' }); onLinked(); } catch (err) { setState({ busy: false, message: '', error: errorText(err, 'Could not link these releases.') }); } };
  const available = (preview?.releases || []).filter(row => !row.linked);
  return <section className="dg-panel dg-catalog-link"><header><div><h2>Bring your existing TRB catalog</h2><p>Already releasing with The Record Base under this email? Link those releases here without re-uploading.</p></div>{!preview && <button className="dg-secondary" disabled={state.busy} onClick={load}>{state.busy ? 'Looking up…' : 'Find my releases'}</button>}</header>
    {state.error && <p className="dg-error dg-pad">{state.error}</p>}{state.message && <div className="dg-notice dg-pad">{state.message}</div>}
    {preview && (!preview.matched_account ? <div className="dg-empty"><Search /><b>No TRB account found for this email</b><p>Sign in to the portal with the same email you use on therecordbase.com.</p></div> : <>
      <div className="dg-settings-list">{available.map(row => <label key={row.id} className="dg-check-row"><input type="checkbox" checked={selected.includes(row.id)} onChange={e => setSelected(e.target.checked ? [...selected, row.id] : selected.filter(id => id !== row.id))} /><div><b>{row.title}</b><small>{(row.primary_artists || []).join(', ')} · {row.release_date || 'No date'}{row.upc ? ` · UPC ${row.upc}` : ''}</small></div><em>{statusLabel(row.status, 'draft')}</em></label>)}{!available.length && <div className="dg-empty"><CheckCircle2 /><b>Everything is linked</b><p>{preview.already_linked_count} release{preview.already_linked_count === 1 ? '' : 's'} already in this portal.</p></div>}</div>
      {!!available.length && <div className="dg-form-actions dg-pad"><button className="dg-button" disabled={state.busy || !selected.length} onClick={link}>Link {selected.length || ''} release{selected.length === 1 ? '' : 's'}</button></div>}
    </>)}
  </section>;
}

function DemoEarnings() {
  const statements = [{ period: 'October 2026', streams: 482310, gross_cents: 168420, fee_cents: 12632, net_cents: 155788, lines: [{ release_id: 'p4', release_title: 'Afterimage', platform: 'spotify', stream_count: 301200, gross_cents: 105420, amount_cents: 97514, beneficiary_user_id: 'a1' }, { release_id: 'p5', release_title: 'Static Bloom', platform: 'apple music', stream_count: 181110, gross_cents: 63000, amount_cents: 58276, beneficiary_user_id: 'a2' }] }, { period: 'September 2026', streams: 391004, gross_cents: 137860, fee_cents: 10340, net_cents: 127520, lines: [{ release_id: 'p4', release_title: 'Afterimage', platform: 'spotify', stream_count: 391004, gross_cents: 137860, amount_cents: 127520, beneficiary_user_id: 'a1' }] }];
  return <><DemoHeader eyebrow="ROYALTIES" title="Artist royalties" description="What each artist on your roster has earned. The Record Base keeps 7.5% and credits the rest to the artist who submitted the release." />
    <div className="dg-kpis"><Kpi label="Credited to artists" value={money(283308)} note="After TRB fee" icon={BarChart3} /><Kpi label="Available to artists" value={money(141220)} note="Not yet requested" icon={CheckCircle2} /><Kpi label="Requested" value={money(25000)} note="Waiting to be paid" icon={CircleAlert} /><Kpi label="Paid out" value={money(117088)} note="Sent by TRB" icon={Check} /></div>
    <div className="dg-stack"><section className="dg-panel"><header><div><h2>Artist balances</h2><p>Payouts are requested by each artist and sent by The Record Base</p></div></header><div className="dg-table-scroll"><table className="dg-table"><thead><tr><th>Artist</th><th>Available</th><th>Requested</th><th>Paid out</th></tr></thead><tbody>{[['June Park', 98420, 25000, 101614], ['The Coastline', 42800, 0, 15474]].map(([name, available, requested, paid]) => <tr key={name}><td><b>{name}</b></td><td>{money(available)}</td><td>{money(requested)}</td><td>{money(paid)}</td></tr>)}</tbody></table></div></section>
      <StatementsPanel statements={statements} artistNames={{ a1: 'June Park', a2: 'The Coastline' }} label demo /></div></>;
}

function DemoBilling() {
  return <><DemoHeader eyebrow="SUBSCRIPTION" title="Billing" description="Your DistroGrid plan, payment method, and invoices. Payments are processed securely by Stripe." />
    <div className="dg-demo-two dg-live-settings"><section className="dg-panel dg-billing-plan"><header><div><h2>Current plan</h2><p>Pro portal + Launch API</p></div><b className="dg-pill green">Active</b></header><div className="dg-billing-body"><div className="dg-billing-total"><b>{money(34800)}</b><span>/month</span></div><p>Renews on Jan 6, 2027.</p><div className="dg-form-actions dg-billing-actions"><button className="dg-button" type="button">Manage billing <ArrowRight /></button><button className="dg-secondary dg-danger-text" type="button">Cancel subscription</button></div></div></section>
      <PlanChangePanel demo billing={{ portal_plan: 'pro', billing_cycle: 'monthly', subscription_status: 'active', stripe_subscription_id: 'sub_demo', usage: { artists: 64, staff: 4, releases_this_year: 1180 }, plan_options: demoPlanOptions }} onChanged={() => {}} />
      <section className="dg-panel"><header><div><h2>Invoices</h2><p>Receipts from Stripe</p></div></header><div className="dg-settings-list">{[['DG-0012', 'Dec 6, 2026'], ['DG-0011', 'Nov 6, 2026'], ['DG-0010', 'Oct 6, 2026']].map(([number, date]) => <div key={number}><span>DG</span><div><b>{number} · {money(34800)}</b><small>{date}</small></div><em className="ok">paid</em></div>)}</div></section></div></>;
}

const compact = value => (Number(value) || 0).toLocaleString('en-US', { notation: (Number(value) || 0) >= 100000 ? 'compact' : 'standard', maximumFractionDigits: 1 });
const dayLabel = value => value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
const ANALYTICS_RANGES = [[7, '7 days'], [28, '28 days'], [90, '90 days'], [365, '12 months']];
let countryNames = null;
const countryName = code => { try { countryNames = countryNames || new Intl.DisplayNames(['en'], { type: 'region' }); return code && code.length === 2 ? countryNames.of(code) || code : code; } catch { return code; } };

function StreamsTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  return <div className="dg-chart-tip"><small>{new Date(`${payload[0].payload.date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</small><b>{(payload[0].value || 0).toLocaleString()} streams</b></div>;
}

function ShareList({ title, subtitle, rows, total, labelFor = row => row.key, limit = 8 }) {
  return <section className="dg-panel dg-share"><header><div><h2>{title}</h2><p>{subtitle}</p></div></header>
    {rows.length ? <ol>{rows.slice(0, limit).map(row => { const share = total ? row.streams / total * 100 : 0; return <li key={row.key}><span><b>{labelFor(row)}</b><small>{row.streams.toLocaleString()} · {share.toFixed(share < 10 ? 1 : 0)}%</small></span><i><em style={{ width: `${Math.max(2, share)}%` }} /></i></li>; })}</ol> : <div className="dg-empty"><b>No data in this range</b></div>}
  </section>;
}

function AnalyticsBody({ data, days, setDays, releaseId, setReleaseId, releaseOptions, artist, demo = false }) {
  const change = data.change_percent;
  const top = data.platforms?.[0];
  return <>
    <div className="dg-analytics-bar">
      <div className="dg-billing-choice" role="group" aria-label="Date range">{ANALYTICS_RANGES.map(([value, label]) => <button key={value} type="button" className={days === value ? 'active' : ''} onClick={() => setDays(value)}>{label}</button>)}</div>
      {releaseOptions.length > 1 && <select className="dg-analytics-select" value={releaseId} onChange={event => setReleaseId(event.target.value)} aria-label="Release"><option value="">All releases</option>{releaseOptions.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select>}
    </div>
    {!data.has_data ? <div className="dg-panel dg-empty"><BarChart3 /><b>No streaming data yet</b><p>{artist ? 'Your numbers appear here as soon as The Record Base adds store reports for your releases. We’ll email you when they’re in.' : 'Streaming numbers appear here as soon as The Record Base adds store reports for your catalog. Your team and artists are emailed when new data arrives.'}</p></div> : <>
      <div className="dg-kpis">
        <Kpi label={`Streams · last ${days === 365 ? '12 months' : `${days} days`}`} value={compact(data.total_streams)} note={change === null || change === undefined ? 'No earlier period to compare' : `${change >= 0 ? '+' : ''}${change}% vs previous period`} icon={change < 0 ? CircleAlert : Activity} />
        <Kpi label="Top store" value={top?.key || '—'} note={top ? `${Math.round(top.streams / Math.max(1, data.total_streams) * 100)}% of streams` : 'No store data'} icon={RadioTower} />
        <Kpi label="Countries" value={(data.countries || []).filter(row => row.key !== 'Unknown').length} note={data.countries?.[0] ? `Most from ${countryName(data.countries[0].key)}` : 'No country data'} icon={Globe2} />
        <Kpi label="Latest report" value={shortDate(`${data.latest_date}T12:00:00`).replace(/, \d{4}$/, '')} note="Stores report 2–7 days behind" icon={CheckCircle2} />
      </div>
      <section className="dg-panel dg-trend"><header><div><h2>Daily streams</h2><p>{dayLabel(data.date_from)} – {dayLabel(data.date_to)}</p></div>{data.previous_streams > 0 && <span className="dg-statement-totals"><small>Previous period</small><b>{compact(data.previous_streams)}</b></span>}</header>
        <div className="dg-trend-chart"><ResponsiveContainer width="100%" height={260}><AreaChart data={data.series} margin={{ top: 12, right: 18, bottom: 0, left: 0 }}>
          <defs><linearGradient id="dgStreamFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0070f3" stopOpacity={0.35} /><stop offset="100%" stopColor="#0070f3" stopOpacity={0} /></linearGradient></defs>
          <CartesianGrid stroke="#ffffff10" vertical={false} />
          <XAxis dataKey="date" tickFormatter={dayLabel} tick={{ fill: '#8b919c', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={28} />
          <YAxis tickFormatter={compact} tick={{ fill: '#8b919c', fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
          <Tooltip content={<StreamsTooltip />} cursor={{ stroke: '#ffffff30' }} />
          <Area type="monotone" dataKey="streams" stroke="#3b8cff" strokeWidth={2} fill="url(#dgStreamFill)" isAnimationActive={!demo} />
        </AreaChart></ResponsiveContainer></div>
      </section>
      <div className="dg-analytics-grid">
        <ShareList title="Stores" subtitle="Where people are listening" rows={data.platforms || []} total={data.total_streams} />
        <ShareList title="Countries" subtitle="Top listening markets" rows={data.countries || []} total={data.total_streams} labelFor={row => countryName(row.key)} />
      </div>
      <section className="dg-panel"><header><div><h2>{releaseId ? 'Tracks' : 'Top releases and tracks'}</h2><p>Streams in the selected range</p></div></header><div className="dg-table-scroll"><table className="dg-table"><thead><tr><th>Track</th><th>Release</th><th>ISRC</th><th className="num">Streams</th><th className="num">Share</th></tr></thead><tbody>
        {(data.tracks || []).slice(0, 25).map(row => <tr key={row.isrc}><td>{row.title || 'Untitled track'}</td><td>{row.release_title}</td><td className="dg-mono">{row.isrc}</td><td className="num">{row.streams.toLocaleString()}</td><td className="num">{(row.streams / Math.max(1, data.total_streams) * 100).toFixed(1)}%</td></tr>)}
        {!(data.tracks || []).length && (data.releases || []).map(row => <tr key={row.release_id}><td>—</td><td>{row.title}</td><td>—</td><td className="num">{row.streams.toLocaleString()}</td><td className="num">{(row.streams / Math.max(1, data.total_streams) * 100).toFixed(1)}%</td></tr>)}
      </tbody></table></div></section>
    </>}
  </>;
}

function WorkspaceAnalytics() {
  const nav = useNavigate(); const location = useLocation(); const basePath = workspaceBase(location.pathname);
  const { session, failed } = useWorkspaceSession();
  const [days, setDays] = useState(28); const [releaseId, setReleaseId] = useState('');
  const [data, setData] = useState(null); const [error, setError] = useState(''); const [releaseOptions, setReleaseOptions] = useState([]);
  const artist = isArtistAccount(session?.user);
  useEffect(() => { if (session) dg.getReporting().then(({ data: report }) => setReleaseOptions((report.data || []).map(row => ({ id: row.release_id, title: row.title })))).catch(() => {}); }, [session]);
  useEffect(() => {
    if (!session) return;
    let live = true; setError('');
    dg.getAnalytics(days, releaseId || undefined).then(({ data: result }) => { if (live) setData(result); }).catch(err => { if (live) setError(errorText(err, 'Could not load analytics.')); });
    return () => { live = false; };
  }, [session, days, releaseId]);
  if (failed) return <Navigate to="/login" replace />;
  if (!session) return <div className="dg-loading"><div /></div>;
  if (!tenantCan(session.user, 'releases:view')) return <Navigate to={basePath} replace />;
  const seenSession = { ...session, user: { ...session.user, analytics_seen_at: new Date().toISOString() } };
  return <WorkspaceShell {...seenSession} basePath={basePath} active="analytics" onLogout={() => dg.logout().then(() => nav('/'))}>
    <DemoHeader eyebrow={artist ? 'YOUR AUDIENCE' : 'STREAMING ANALYTICS'} title="Analytics" description={artist ? 'Streams for the releases you submitted, by day, store and country.' : 'Streams across your catalog, by day, store, country and release. Artists see their own releases.'} />
    {error && <div className="dg-notice" role="alert">{error}</div>}
    {!data && !error ? <div className="dg-panel dg-empty"><div className="dg-spinner" /><b>Loading analytics…</b></div> : data && <AnalyticsBody data={data} days={days} setDays={setDays} releaseId={releaseId} setReleaseId={setReleaseId} releaseOptions={releaseOptions} artist={artist} />}
  </WorkspaceShell>;
}

function demoAnalytics(days) {
  const end = new Date('2026-12-04T00:00:00Z'); const series = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(end); day.setUTCDate(end.getUTCDate() - i); const t = days - i;
    series.push({ date: day.toISOString().slice(0, 10), streams: Math.round(14000 + t * (days > 90 ? 40 : 210) + Math.sin(t / 2.2) * 2600 + ((day.getUTCDay() === 5 || day.getUTCDay() === 6) ? 3800 : 0)) });
  }
  const total = series.reduce((sum, row) => sum + row.streams, 0);
  const split = (pairs) => pairs.map(([key, share]) => ({ key, streams: Math.round(total * share) }));
  return { has_data: true, days, date_from: series[0].date, date_to: series[series.length - 1].date, latest_date: series[series.length - 1].date, total_streams: total, previous_streams: Math.round(total * 0.84), change_percent: 19.2, series,
    platforms: split([['Spotify', 0.58], ['Apple Music', 0.17], ['YouTube', 0.11], ['Amazon Music', 0.06], ['TikTok', 0.05], ['Deezer', 0.03]]),
    countries: split([['US', 0.41], ['GB', 0.12], ['NG', 0.09], ['CA', 0.07], ['DE', 0.06], ['BR', 0.05], ['AU', 0.04], ['FR', 0.03]]),
    releases: [{ release_id: 'p4', title: 'Afterimage', streams: Math.round(total * 0.62) }, { release_id: 'p2', title: 'Static Bloom', streams: Math.round(total * 0.38) }],
    tracks: [['USNL12600101', 'Afterimage', 'Afterimage', 0.44], ['USNL12600102', 'Night Drive', 'Afterimage', 0.18], ['USNL12600201', 'Static Bloom', 'Static Bloom', 0.27], ['USNL12600202', 'Glasshouse', 'Static Bloom', 0.11]].map(([isrc, title, release_title, share]) => ({ isrc, title, release_title, streams: Math.round(total * share) })).sort((a, b) => b.streams - a.streams) };
}

function DemoAnalytics() {
  const [days, setDays] = useState(28);
  return <><DemoHeader eyebrow="STREAMING ANALYTICS" title="Analytics" description="Streams across your catalog, by day, store, country and release. Artists see their own releases." />
    <AnalyticsBody data={demoAnalytics(days)} days={days} setDays={setDays} releaseId="" setReleaseId={() => {}} releaseOptions={[]} artist={false} demo /></>;
}

/* ---------- Demo: artist view and fuller label pages ---------- */
const demoArtistSession = { ...demoSession, user: { name: 'June Park', role: 'artist', permissions: ['releases:view', 'releases:create', 'artists:manage', 'royalties:view', 'content_id:request'] } };
const demoArtistReleases = [
  { id: 'preview-4', title: 'Afterimage', primary_artists: ['June Park'], status: 'live', distrogrid_label_status: 'approved', moderation_status: 'APPROVED', delivery_status: 'live', upc: '196871234501', release_date: '2026-10-18' },
  { id: 'preview-7', title: 'Glasshouse', primary_artists: ['June Park'], status: 'label_review', distrogrid_label_status: 'review', moderation_status: 'not started', delivery_status: 'not submitted', upc: '', release_date: '2027-01-16' },
  { id: 'preview-8', title: 'Night Drive (Demo)', primary_artists: ['June Park'], status: 'draft', distrogrid_label_status: 'draft', moderation_status: 'not started', delivery_status: 'not submitted', upc: '', release_date: '' },
];
const demoCatalog = [
  ['Afterimage', 'June Park', '196871234501', 3, 'live'], ['Static Bloom', 'The Coastline', '196871234518', 4, 'live'], ['Paper Planes', 'Low Season', '196871234525', 1, 'delivered'],
  ['Lucid Hours', 'Mira North', '196871234532', 6, 'in quality review'], ['Midnight Service', 'Arden Vale', 'Assigned on approval', 2, 'label review'], ['Open Water', 'Noah Gray', 'Assigned on approval', 2, 'changes requested'],
];

function DemoModeSwitch({ artist }) {
  return <div className="dg-demo-switch" role="group" aria-label="Demo perspective"><span>Viewing as</span><Link className={!artist ? 'active' : ''} to="/demo">Label owner</Link><Link className={artist ? 'active' : ''} to="/demo/artist">Artist</Link></div>;
}

function DemoCatalog() {
  const [message, setMessage] = useState('');
  const exportCsv = () => {
    const rows = [['release', 'artist', 'upc', 'tracks', 'status'], ...demoCatalog];
    const blob = new Blob([rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'northline-catalog-demo.csv'; a.click(); URL.revokeObjectURL(url);
    setMessage('Demo catalog exported. Live accounts export the full catalog with every identifier.');
  };
  return <><DemoHeader eyebrow="CANONICAL CATALOG" title="Catalog" description="One source of truth for releases, tracks, artists, and store identifiers." action={<button className="dg-secondary" onClick={exportCsv}><FileAudio2 /> Export catalog CSV</button>} />
    {message && <div className="dg-notice" role="status">{message}</div>}
    <div className="dg-kpis"><Kpi label="Releases" value="6" note="4 delivered or live" icon={Layers3} /><Kpi label="Tracks" value="18" note="17 ISRCs assigned" icon={Music2} /><Kpi label="Artists" value="5" note="All store-mapped" icon={Users2} /><Kpi label="Territories" value="Worldwide" note="Default rights" icon={Globe2} /></div>
    <section className="dg-panel"><header><div><h2>Releases and identifiers</h2><p>UPCs are assigned when a release is approved</p></div></header><div className="dg-table-scroll"><table className="dg-table"><thead><tr><th>Release</th><th>Artist</th><th>UPC</th><th className="num">Tracks</th><th>Status</th></tr></thead><tbody>
      {demoCatalog.map(([title, artist, upc, tracks, status]) => <tr key={title}><td>{title}</td><td>{artist}</td><td className="dg-mono">{upc}</td><td className="num">{tracks}</td><td><em className={['live', 'delivered'].includes(status) ? 'ok' : ''}>{status}</em></td></tr>)}
    </tbody></table></div></section></>;
}

function DemoBranding() {
  const [saved, setSaved] = useState(''); const [logo, setLogo] = useState(false);
  return <><DemoHeader eyebrow="WHITE-LABEL PORTAL" title="Branding & domains" description="Set your portal URL, custom domain, and the identity artists and staff see." />
    {saved && <div className="dg-notice" role="status">{saved}</div>}
    <div className="dg-demo-two dg-live-settings">
      <section className="dg-panel dg-demo-brand"><h2>Portal identity</h2>
        <label>Brand name<input defaultValue="Northline Distribution" /></label>
        <label>Logo <small>PNG, SVG or WebP, shown on sign-in and in the workspace</small><span className="dg-demo-logo"><i>{logo ? 'NL' : '+'}</i><button type="button" className="dg-secondary small" onClick={() => setLogo(true)}>{logo ? 'Replace logo' : 'Upload logo'}</button></span></label>
        <div className="dg-demo-colors"><label>Primary color<input type="color" defaultValue="#0070f3" /></label><label>Accent color<input type="color" defaultValue="#10b981" /></label></div>
        <label>Support email<input defaultValue="support@northlinemusic.example" /></label>
        <label>Portal URL<input defaultValue="distrogrid.therecordbase.com/northline" readOnly /></label>
        <button className="dg-button" onClick={() => setSaved('Demo branding saved. Live portals update for every artist and staff member immediately.')}>Save branding</button>
      </section>
      <div className="dg-stack">
        <section className="dg-panel dg-health"><header><div><h2>Custom domain</h2><p>portal.northlinemusic.example</p></div><b className="dg-pill green">Secure & live</b></header>{[['CNAME record', 'portal → wl.therecordbase.com'], ['SSL certificate', 'Issued and auto-renewing'], ['Artist sign-in', 'portal.northlinemusic.example/login'], ['Staff sign-in', 'portal.northlinemusic.example/admin']].map(([name, status]) => <div key={name}><i /><span><b>{name}</b><small>{status}</small></span></div>)}</section>
        <section className="dg-panel dg-health"><header><div><h2>Branded email</h2><p>releases@northlinemusic.example</p></div><b className="dg-pill green">Verified</b></header>{[['SPF', 'Verified'], ['DKIM', 'Verified'], ['Sends', 'Invitations, password resets, release and analytics updates'], ['Reply-to', 'support@northlinemusic.example']].map(([name, status]) => <div key={name}><i /><span><b>{name}</b><small>{status}</small></span></div>)}</section>
      </div>
    </div></>;
}

function DemoActivity() {
  const rows = [['release.label_approved', 'Evan Ross', 'Lucid Hours', '2h ago'], ['analytics.imported', 'The Record Base', 'Store trends Nov 7 – Dec 4', '5h ago'], ['member.invited', 'Maya Chen', 'jordan@example.com', 'Yesterday'], ['release.changes_requested', 'Evan Ross', 'Open Water', 'Yesterday'], ['branding.updated', 'Maya Chen', 'Primary color', '3 days ago']];
  return <section className="dg-panel"><header><div><h2>Activity log</h2><p>Every approval, invite and setting change, kept for your records</p></div><b className="dg-pill">Pro</b></header><div className="dg-table-scroll"><table className="dg-table"><thead><tr><th>Action</th><th>By</th><th>Target</th><th>When</th></tr></thead><tbody>{rows.map(([action, actor, target, when]) => <tr key={action + target}><td className="dg-mono">{action}</td><td>{actor}</td><td>{target}</td><td>{when}</td></tr>)}</tbody></table></div></section>;
}

function DemoSignupToggle() {
  const [open, setOpen] = useState(true);
  return <section className="dg-panel dg-access-editor"><header><div><h2>Public artist signup</h2><p>{open ? 'On: artists can create an account at your portal; you approve each one before access starts.' : 'Off: artists can only join through an invitation.'}</p></div><button className="dg-secondary" onClick={() => setOpen(!open)}>{open ? 'Turn off' : 'Turn on'}</button></header></section>;
}

function DemoLabelReleaseDetail({ release }) {
  const [decision, setDecision] = useState('');
  const reviewing = release.distrogrid_label_status === 'review' && !decision;
  return <><DemoReleaseDetail release={release} />
    {release.distrogrid_label_status === 'review' && <section className="dg-panel dg-review-decision dg-demo-decision"><header><div><h2>Label decision</h2><p>Approved releases go straight to The Record Base’s quality review queue.</p></div></header>
      {reviewing ? <div className="dg-form-actions dg-pad"><button className="dg-secondary" onClick={() => setDecision('changes')}>Request changes</button><button className="dg-button" onClick={() => setDecision('approved')}><Check /> Approve release</button></div>
        : <div className="dg-notice dg-pad" role="status">{decision === 'approved' ? 'Approved. In a live portal this release is now in TRB’s staff queue and the artist is emailed.' : 'Changes requested. In a live portal the artist is emailed your reason and can resubmit.'}</div>}
    </section>}</>;
}

function DemoArtistHome() {
  return <><DemoHeader eyebrow="NORTHLINE MUSIC" title={`${greeting()}, June.`} description="Your releases, streams and earnings with Northline Music." action={<Link className="dg-button" to="/demo/artist/releases/new"><Plus /> New release</Link>} />
    <div className="dg-kpis"><Kpi label="Releases" value="3" note="1 live · 1 in label review" icon={FileAudio2} /><Kpi label="Streams · 28 days" value="223.5K" note="+19% vs previous period" icon={Activity} /><Kpi label="Available to withdraw" value={money(98420)} note="After TRB fee" icon={WalletCards} /><Kpi label="Top store" value="Spotify" note="58% of streams" icon={RadioTower} /></div>
    <DemoArtistReleaseList /></>;
}

function DemoArtistReleaseList() {
  return <section className="dg-panel dg-demo-table"><header><div><h2>My releases</h2><p>Drafts stay private until you submit them to your label</p></div></header><div className="dg-release-table"><div className="head"><span>Release</span><span>Label review</span><span>Quality review</span><span>Delivery</span></div>
    {demoArtistReleases.map(r => <Link key={r.id} to={`/demo/artist/releases/${r.id}`}><span><i>{r.title.slice(0, 2).toUpperCase()}</i><b>{r.title}<small>{r.release_date ? `Release date ${shortDate(`${r.release_date}T12:00:00`)}` : 'No date yet'}</small></b></span><span className="dg-pill">{statusLabel(r.distrogrid_label_status, 'draft')}</span><span className="dg-pill">{statusLabel(r.moderation_status, 'not started')}</span><span>{statusLabel(r.delivery_status, 'not submitted')} <ChevronRight /></span></Link>)}
  </div></section>;
}

function DemoCatalogLink() {
  const [found, setFound] = useState(false); const [linked, setLinked] = useState(false);
  return <section className="dg-panel dg-catalog-link"><header><div><h2>Bring your existing TRB catalog</h2><p>Already releasing with The Record Base under this email? Link those releases here without re-uploading.</p></div>{!found && <button className="dg-secondary" onClick={() => setFound(true)}>Find my releases</button>}</header>
    {found && (linked ? <div className="dg-notice dg-pad" role="status">2 releases linked. In a live portal they appear here with their delivery history, analytics and earnings.</div> : <><div className="dg-settings-list">{[['Coastal Light', '2025-06-13', '196871100211'], ['Paper Moon (Acoustic)', '2025-11-07', '196871100228']].map(([title, day, upc]) => <label key={title} className="dg-check-row"><input type="checkbox" defaultChecked /><div><b>{title}</b><small>June Park · {day} · UPC {upc}</small></div><em>live</em></label>)}</div><div className="dg-form-actions dg-pad"><button className="dg-button" onClick={() => setLinked(true)}>Link 2 releases</button></div></>)}
  </section>;
}

function DemoContentId() {
  const [requested, setRequested] = useState(false); const [certified, setCertified] = useState(false); const [saved, setSaved] = useState(false);
  return <section className="dg-panel dg-demo-brand"><header className="dg-inline-head"><h2>YouTube Content ID</h2><b className={`dg-pill ${saved && requested ? 'green' : ''}`}>{saved && requested ? 'Requested' : 'Not requested'}</b></header>
    <p className="dg-muted">Monetize uploads of this release on YouTube. Only request it for audio you fully own, with no uncleared samples or loops.</p>
    <div className="dg-stack-form"><label className="dg-rights-check"><input type="checkbox" checked={requested} onChange={e => { setRequested(e.target.checked); setSaved(false); }} /><span><b>Request Content ID for this release</b><small>Applied after label approval and rights review.</small></span></label>
      {requested && <label className="dg-rights-check"><input type="checkbox" checked={certified} onChange={e => setCertified(e.target.checked)} /><span><b>I control all audio and visual rights</b><small>Required for Content ID.</small></span></label>}
      {saved && <div className="dg-notice" role="status">{requested ? 'Content ID requested. Your label and TRB review rights before anything is claimed.' : 'Content ID request removed.'}</div>}
      <button className="dg-button" disabled={requested && !certified} onClick={() => setSaved(true)}>Save Content ID choice</button></div>
  </section>;
}

function DemoArtistReleaseDetail({ release }) {
  const [submitted, setSubmitted] = useState(false);
  return <><DemoHeader eyebrow="MY RELEASE" title={release.title} description={release.status === 'draft' ? 'Draft: only you can see this until you submit it to Northline Music.' : 'Track progress from label review to stores.'} action={<Link className="dg-secondary" to="/demo/artist/releases"><ArrowRight /> Back to releases</Link>} />
    {release.status === 'draft' && <div className={submitted ? 'dg-notice' : 'dg-preview-note'} role="status">{submitted ? 'Submitted. Northline Music has been emailed and will review it; you’ll get an email when they decide.' : <><span>Draft</span><p>Metadata, artwork and audio are complete.</p><button className="dg-button" onClick={() => setSubmitted(true)}>Submit to label</button></>}</div>}
    <div className="dg-demo-two"><section className="dg-panel dg-health"><header><div><h2>Progress</h2><p>Where this release is now</p></div><b className="dg-pill green">{statusLabel(submitted ? 'label review' : release.status, '')}</b></header>{[['Label review', submitted ? 'review' : release.distrogrid_label_status], ['Quality review', release.moderation_status], ['Delivery', release.delivery_status], ['UPC', release.upc || 'Assigned when approved']].map(([name, status]) => <div key={name}><i /><span><b>{name}</b><small>{status}</small></span></div>)}</section>
      <DemoContentId /></div></>;
}

function DemoArtistEarnings() {
  const [amount, setAmount] = useState(''); const [method, setMethod] = useState('PayPal: june@example.com'); const [requests, setRequests] = useState([{ id: 'p1', amount_cents: 25000, created_at: '2026-11-20T12:00:00Z', payout_method: 'PayPal: june@example.com', status: 'paid' }]); const [available, setAvailable] = useState(98420); const [message, setMessage] = useState('');
  const submit = event => { event.preventDefault(); const cents = Math.round(Number(amount) * 100); if (!cents || cents > available) { setMessage(cents > available ? 'That’s more than your available balance.' : 'Enter an amount to withdraw.'); return; } setRequests([{ id: String(Date.now()), amount_cents: cents, created_at: new Date().toISOString(), payout_method: method, status: 'requested' }, ...requests]); setAvailable(available - cents); setAmount(''); setMessage('Payout requested. In a live portal TRB is notified and marks it paid with a reference.'); };
  const statements = [{ period: 'October 2026', streams: 301200, gross_cents: 105420, fee_cents: 7906, net_cents: 97514, lines: [{ release_id: 'p4', release_title: 'Afterimage', platform: 'spotify', stream_count: 301200, gross_cents: 105420, amount_cents: 97514, beneficiary_user_id: 'a1' }] }];
  return <><DemoHeader eyebrow="YOUR EARNINGS" title="Earnings" description="Store royalties from your releases. The Record Base keeps 7.5% and the rest is credited to you." />
    <div className="dg-kpis"><Kpi label="Available to withdraw" value={money(available)} note="Cleared earnings" icon={CheckCircle2} /><Kpi label="Requested" value={money(requests.filter(r => r.status === 'requested').reduce((s, r) => s + r.amount_cents, 0))} note="Waiting to be paid" icon={CircleAlert} /><Kpi label="Paid out" value={money(requests.filter(r => r.status === 'paid').reduce((s, r) => s + r.amount_cents, 0))} note="Sent by TRB" icon={Check} /><Kpi label="Lifetime earnings" value={money(123420)} note="After TRB fee" icon={BarChart3} /></div>
    <div className="dg-demo-two dg-live-settings"><div className="dg-stack"><StatementsPanel statements={statements} demo /></div>
      <section className="dg-panel dg-demo-brand"><h2>Withdraw earnings</h2><p className="dg-muted">Available now: <b>{money(available)}</b></p>
        <form className="dg-stack-form" onSubmit={submit}><label>Amount (USD)<input inputMode="decimal" placeholder="0.00" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} /></label><label>Send payment to<input value={method} onChange={e => setMethod(e.target.value)} /></label>{message && <div className="dg-notice" role="status">{message}</div>}<button className="dg-button" disabled={available < 1}>Request payout <ArrowRight /></button><button type="button" className="dg-link-inline" onClick={() => setAmount((available / 100).toFixed(2))}>Withdraw full balance</button></form>
        <div className="dg-settings-list dg-payout-history">{requests.map(row => <div key={row.id}><span>$</span><div><b>{money(row.amount_cents)}</b><small>{shortDate(row.created_at)} · {row.payout_method}</small></div><em className={row.status === 'paid' ? 'ok' : ''}>{row.status}</em></div>)}</div>
      </section></div></>;
}

function DemoArtistAnalytics() {
  const [days, setDays] = useState(28);
  const full = demoAnalytics(days); const share = 0.44;
  const data = { ...full, total_streams: Math.round(full.total_streams * share), previous_streams: Math.round(full.previous_streams * share), series: full.series.map(row => ({ ...row, streams: Math.round(row.streams * share) })),
    platforms: full.platforms.map(row => ({ ...row, streams: Math.round(row.streams * share) })), countries: full.countries.map(row => ({ ...row, streams: Math.round(row.streams * share) })),
    releases: [{ release_id: 'p4', title: 'Afterimage', streams: Math.round(full.total_streams * share) }], tracks: full.tracks.filter(row => row.release_title === 'Afterimage').map(row => ({ ...row, streams: Math.round(row.streams * share / 0.62) })) };
  return <><DemoHeader eyebrow="YOUR AUDIENCE" title="Analytics" description="Streams for the releases you submitted, by day, store and country." />
    <AnalyticsBody data={data} days={days} setDays={setDays} releaseId="" setReleaseId={() => {}} releaseOptions={[]} artist demo /></>;
}

function DemoArtistSettings() {
  return <><DemoHeader eyebrow="ACCOUNT" title="Your account" description="Your sign-in details and the artist names you release under." />
    <div className="dg-demo-two dg-live-settings"><section className="dg-panel dg-demo-brand"><h2>Profile</h2><label>Name<input defaultValue="June Park" /></label><label>Email<input defaultValue="june@example.com" /></label><label>Password<input type="password" defaultValue="demo-password" readOnly /></label><p className="dg-muted">Forgot your password? Use “Forgot password” on your label’s sign-in page.</p></section>
      <section className="dg-panel"><header><div><h2>Notifications</h2><p>Emails from Northline Music</p></div></header><div className="dg-settings-list">{[['Release decisions', 'When your label approves or requests changes'], ['Delivery updates', 'When a release goes live'], ['New streaming numbers', 'When TRB adds store analytics'], ['Payouts', 'When a payout is sent']].map(([name, detail]) => <div key={name}><span><Check /></span><div><b>{name}</b><small>{detail}</small></div><em className="ok">on</em></div>)}</div></section></div></>;
}

function DemoArtistAccount({ path }) {
  const nav = useNavigate(); const parts = path.split('/').filter(Boolean); const view = parts[0] || 'overview';
  const shell = (active, children, note = 'Representative data only. Nothing here affects a live account.') => <WorkspaceShell {...demoArtistSession} basePath="/demo/artist" active={active} demo onLogout={() => nav('/')}><DemoModeSwitch artist /><div className="dg-preview-note"><span>Demo artist</span><p>{note}</p></div>{children}</WorkspaceShell>;
  if (view === 'releases' && parts[1] === 'new') return shell('releases', <DemoReleaseBuilder />, 'Walk through the release builder. Nothing is uploaded or submitted.');
  if (view === 'releases' && parts[1]) { const release = demoArtistReleases.find(row => row.id === parts[1]); return release ? shell('releases', <DemoArtistReleaseDetail release={release} />) : <Navigate to="/demo/artist/releases" replace />; }
  if (view === 'releases') return shell('releases', <><DemoHeader eyebrow="RELEASE WORKSPACE" title="My releases" description="Start with metadata, then add artwork and audio. Submit to your label when it’s ready." action={<Link className="dg-button" to="/demo/artist/releases/new"><Plus /> New release</Link>} /><DemoArtistReleaseList /><DemoCatalogLink /></>);
  if (view === 'artists') return shell('artists', <DemoArtists />);
  if (view === 'analytics') return shell('analytics', <DemoArtistAnalytics />);
  if (view === 'presaves') return shell('presaves', <DemoPresaves artist />);
  if (view === 'earnings') return shell('earnings', <DemoArtistEarnings />, 'Payout requests are simulated here.');
  if (view === 'settings') return shell('settings', <DemoArtistSettings />);
  return shell('overview', <DemoArtistHome />);
}

/* ------------------------------------------------------------------------ */
/* Bulk release upload (label staff).                                       */
/* ------------------------------------------------------------------------ */

const BULK_STEPS = ['Spreadsheet', 'Artwork & audio', 'Send to TRB'];
const fileKey = name => String(name || '').split(/[\\/]/).pop().trim().toLowerCase();

function BulkSteps({ step }) {
  return <ol className="dg-bulk-steps">{BULK_STEPS.map((label, index) => <li key={label} className={index < step ? 'done' : index === step ? 'active' : ''}><span>{index < step ? <Check /> : index + 1}</span>{label}</li>)}</ol>;
}

function BulkDrop({ label, hint, accept, multiple = false, folder = false, onFiles, icon: Icon = FileSpreadsheet }) {
  const [over, setOver] = useState(false);
  return <div className="dg-bulk-dropwrap">
    <label className={`dg-bulk-drop${over ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); const files = [...(e.dataTransfer.files || [])]; if (files.length) onFiles(files); }}>
      <input type="file" accept={accept} multiple={multiple} onChange={e => { const files = [...(e.target.files || [])]; e.target.value = ''; if (files.length) onFiles(files); }} />
      <Icon /><b>{label}</b><small>{hint}</small>
    </label>
    {folder && <label className="dg-secondary dg-bulk-folder"><input type="file" multiple webkitdirectory="" directory="" onChange={e => { const files = [...(e.target.files || [])]; e.target.value = ''; if (files.length) onFiles(files); }} /><FolderUp /> Choose a folder</label>}
  </div>;
}

function BulkPlan({ plan }) {
  const [open, setOpen] = useState(() => new Set(plan.releases.filter(row => row.errors.length).slice(0, 3).map(row => row.key)));
  const toggle = key => setOpen(current => { const next = new Set(current); next.has(key) ? next.delete(key) : next.add(key); return next; });
  const over = plan.yearly_remaining != null && plan.ready_count > plan.yearly_remaining;
  return <>
    <div className="dg-kpis"><Kpi label="Releases" value={plan.release_count} note={`${plan.track_count} tracks`} icon={Layers3} /><Kpi label="Ready" value={plan.ready_count} note="Will be created as drafts" icon={CheckCircle2} /><Kpi label="Need fixes" value={plan.error_count} note={plan.error_count ? 'Skipped until fixed' : 'Nothing to fix'} icon={CircleAlert} /><Kpi label="Left this year" value={plan.yearly_remaining == null ? 'No cap' : plan.yearly_remaining.toLocaleString()} note={plan.yearly_limit == null ? 'Custom plan' : `of ${plan.yearly_limit.toLocaleString()} releases`} icon={Activity} /></div>
    {over && <div className="dg-notice" role="alert">Only {plan.yearly_remaining.toLocaleString()} releases are left in this year’s allowance. You can create every draft, but sending stops when the allowance runs out.</div>}
    <section className="dg-panel"><header><div><h2>What we found</h2><p>Rows with the same release title, artist and date become one release.</p></div></header>
      <div className="dg-bulk-list">{plan.releases.map(row => <div key={row.key} className={row.errors.length ? 'bad' : ''}>
        <button type="button" onClick={() => toggle(row.key)} aria-expanded={open.has(row.key)}>
          <span className="dg-bulk-title"><b>{row.title || 'Untitled release'}</b><small>{row.artists.join(', ') || 'No artist'} · {row.release_date || 'No date'} · {row.tracks.length} {row.tracks.length === 1 ? 'track' : 'tracks'}</small></span>
          <span className="dg-bulk-owner">{row.artist_account ? <>For <b>{row.artist_account.name}</b></> : 'Label catalog'}</span>
          {row.errors.length ? <em className="warn">{row.errors.length} to fix</em> : <em className="ok">Ready</em>}
          <ChevronRight className={open.has(row.key) ? 'open' : ''} />
        </button>
        {open.has(row.key) && <div className="dg-bulk-detail">
          {row.errors.length > 0 && <ul className="dg-bulk-issues">{row.errors.map(text => <li key={text}><CircleAlert />{text}</li>)}</ul>}
          {row.warnings.length > 0 && <ul className="dg-bulk-issues soft">{row.warnings.map(text => <li key={text}><CircleAlert />{text}</li>)}</ul>}
          <div className="dg-table-scroll"><table className="dg-table"><thead><tr><th>#</th><th>Track</th><th>Audio file</th><th>ISRC</th><th>Writers</th></tr></thead><tbody>{row.tracks.map(track => <tr key={track.number}><td>{track.number}</td><td>{track.title || '—'}{track.explicit && <em>Explicit</em>}</td><td className="dg-mono">{track.audio_file || '—'}</td><td className="dg-mono">{track.isrc || 'Assigned by TRB'}</td><td>{track.writers.map(writer => writer.name).join(', ') || '—'}</td></tr>)}</tbody></table></div>
          <p className="dg-bulk-art">Artwork: <span className="dg-mono">{row.artwork_file || '—'}</span>{row.upc && <> · UPC <span className="dg-mono">{row.upc}</span></>}</p>
        </div>}
      </div>)}</div>
    </section>
  </>;
}

function BulkFiles({ detail, files, progress }) {
  return <div className="dg-bulk-list files">{detail.releases.map(release => {
    const needed = [{ id: `${release.release_id}:art`, name: release.artwork_file, done: release.artwork_uploaded, kind: 'Artwork' }, ...release.tracks.map(track => ({ id: `${release.release_id}:${track.number}`, name: track.audio_file, done: track.uploaded, kind: `Track ${track.number}` }))];
    const doneCount = needed.filter(item => item.done || progress[item.id] === 'done').length;
    return <div key={release.release_id} className={release.state === 'sent' ? 'sent' : ''}>
      <div className="dg-bulk-filehead"><span className="dg-bulk-title"><b>{release.title}</b><small>{(release.artists || []).join(', ')} · {release.release_date}</small></span><em className={release.state === 'sent' ? 'ok' : doneCount === needed.length ? 'ok' : ''}>{release.state === 'sent' ? 'Sent' : `${doneCount} of ${needed.length} files`}</em></div>
      {release.state !== 'sent' && <div className="dg-bulk-chips">{needed.map(item => {
        const state = item.done || progress[item.id] === 'done' ? 'done' : progress[item.id] === 'error' ? 'error' : typeof progress[item.id] === 'number' ? 'busy' : files[fileKey(item.name)] ? 'matched' : 'missing';
        return <span key={item.id} className={state} title={item.kind}>{state === 'done' ? <Check /> : state === 'error' ? <X /> : state === 'busy' ? <i style={{ '--p': `${Math.round(progress[item.id] * 100)}%` }} /> : state === 'matched' ? <FileAudio2 /> : <CircleAlert />}<b>{item.name || item.kind}</b><small>{state === 'done' ? 'Uploaded' : state === 'error' ? 'Failed' : state === 'busy' ? `${Math.round(progress[item.id] * 100)}%` : state === 'matched' ? 'Ready to upload' : 'Not added yet'}</small></span>;
      })}</div>}
    </div>;
  })}</div>;
}

function BulkUploadFlow({ api, demo = false, presavesPath }) {
  const [step, setStep] = useState(0); const [sheet, setSheet] = useState(null); const [plan, setPlan] = useState(null);
  const [rights, setRights] = useState(false); const [busy, setBusy] = useState(''); const [error, setError] = useState('');
  const [detail, setDetail] = useState(null); const [files, setFiles] = useState({}); const [progress, setProgress] = useState({});
  const [sendResult, setSendResult] = useState(null); const [history, setHistory] = useState([]); const [created, setCreated] = useState(null);
  const loadHistory = useCallback(() => api.history().then(rows => setHistory(rows)).catch(() => {}), [api]);
  useEffect(() => { loadHistory(); }, [loadHistory]);
  const readSheet = async ([file]) => {
    setError(''); setPlan(null); setBusy('Reading spreadsheet…');
    try { setSheet(file); setPlan(await api.preview(file)); } catch (err) { setError(errorText(err, 'Could not read that spreadsheet.')); } finally { setBusy(''); }
  };
  const create = async () => {
    setError(''); setBusy('Creating drafts…');
    try { const result = await api.create(sheet); setCreated(result); setDetail(await api.detail(result.import_id)); setStep(1); loadHistory(); } catch (err) { setError(errorText(err, 'Could not create the drafts.')); } finally { setBusy(''); }
  };
  const resume = async id => { setError(''); setBusy('Opening upload…'); try { setDetail(await api.detail(id)); setCreated(null); setProgress({}); setSendResult(null); setStep(1); } catch (err) { setError(errorText(err, 'Could not open that upload.')); } finally { setBusy(''); } };
  const addFiles = list => setFiles(current => { const next = { ...current }; list.forEach(file => { next[fileKey(file.name)] = file; }); return next; });
  const tasks = useMemo(() => {
    if (!detail) return [];
    const out = [];
    detail.releases.filter(release => release.state !== 'sent').forEach(release => {
      const art = files[fileKey(release.artwork_file)];
      if (!release.artwork_uploaded && art && progress[`${release.release_id}:art`] !== 'done') out.push({ id: `${release.release_id}:art`, run: onProgress => api.artwork(release.release_id, art, onProgress) });
      release.tracks.forEach(track => { const file = files[fileKey(track.audio_file)]; if (!track.uploaded && file && progress[`${release.release_id}:${track.number}`] !== 'done') out.push({ id: `${release.release_id}:${track.number}`, run: onProgress => api.audio(release.release_id, track.number, file, onProgress) }); });
    });
    return out;
  }, [detail, files, progress, api]);
  const uploadAll = async () => {
    setError(''); setBusy('Uploading files…'); const queue = [...tasks]; let failed = 0;
    const worker = async () => { while (queue.length) { const task = queue.shift(); setProgress(p => ({ ...p, [task.id]: 0 })); try { await task.run(value => setProgress(p => ({ ...p, [task.id]: Math.min(value, 0.99) }))); setProgress(p => ({ ...p, [task.id]: 'done' })); } catch { failed += 1; setProgress(p => ({ ...p, [task.id]: 'error' })); } } };
    await Promise.all([worker(), worker(), worker()]);
    try { setDetail(await api.detail(detail.id)); } catch { /* keep the local view */ }
    setBusy(''); if (failed) setError(`${failed} ${failed === 1 ? 'file' : 'files'} didn’t upload. Check the format (JPG/PNG artwork, WAV or FLAC audio) and try again.`);
  };
  const ready = detail ? detail.releases.filter(release => release.state === 'ready') : [];
  const waiting = detail ? detail.releases.filter(release => release.state === 'needs_files') : [];
  const send = async () => {
    setError(''); setBusy('Sending to The Record Base…');
    try { const result = await api.send(ready.map(release => release.release_id)); setSendResult(result); setDetail(await api.detail(detail.id)); setStep(2); loadHistory(); } catch (err) { setError(errorText(err, 'Could not send the releases.')); } finally { setBusy(''); }
  };
  const restart = () => { setStep(0); setSheet(null); setPlan(null); setRights(false); setDetail(null); setFiles({}); setProgress({}); setSendResult(null); setCreated(null); setError(''); };
  return <>
    <BulkSteps step={sendResult ? 3 : step} />
    {error && <div className="dg-notice" role="alert">{error}</div>}
    {busy && <div className="dg-bulk-busy" role="status"><div className="dg-spinner" />{busy}</div>}
    {step === 0 && <>
      <section className="dg-panel dg-bulk-intro">
        <div><h2>Start with a spreadsheet</h2><p>Use one row per track. Put the artwork and audio <b>file names</b> in the sheet; you’ll add the files themselves in the next step. Add an artist’s account email to give them the release in their portal.</p>
          <div className="dg-actions">{demo ? <button type="button" className="dg-secondary" onClick={api.template}><Download /> Download template</button> : <a className="dg-secondary" href={dg.bulkTemplateUrl()}><Download /> Download template</a>}{demo && <button type="button" className="dg-secondary" onClick={() => readSheet([new File(['sample'], 'northline-spring-catalog.csv')])}><FileSpreadsheet /> Try the sample sheet</button>}</div>
          <ul className="dg-bulk-rules"><li><Check /> Needed: release title, artist, date, genre, track title, audio file, artwork file and songwriters</li><li><Check /> Separate several names with a semicolon: <span className="dg-mono">June Park; Ava Ruiz</span></li><li><Check /> Leave UPC and ISRC empty and TRB assigns them</li></ul>
        </div>
        <BulkDrop label={sheet ? sheet.name : 'Drop your CSV here'} hint={sheet ? 'Drop another file to replace it' : 'or choose a file · CSV up to 5 MB'} accept=".csv,text/csv,.tsv,.txt" onFiles={readSheet} />
      </section>
      {plan && <><BulkPlan plan={plan} />
        <section className="dg-panel dg-bulk-confirm"><label className="dg-check"><input type="checkbox" checked={rights} onChange={e => setRights(e.target.checked)} /><span>Our label controls the rights to these recordings and artwork, and the details are accurate.</span></label><button className="dg-button" disabled={!rights || !plan.ready_count || !!busy} onClick={create}>Create {plan.ready_count} {plan.ready_count === 1 ? 'draft' : 'drafts'} <ArrowRight /></button></section></>}
    </>}
    {step >= 1 && detail && <>
      {created && <div className="dg-notice" role="status">{created.created.length} {created.created.length === 1 ? 'draft was' : 'drafts were'} created{created.skipped ? `; ${created.skipped} skipped until fixed` : ''}{created.failed?.length ? `; ${created.failed.length} not accepted (${created.failed.map(row => row.title).join(', ')})` : ''}.</div>}
      {step === 1 && <section className="dg-panel dg-bulk-intro"><div><h2>Add artwork and audio</h2><p>Drop everything at once. Files are matched to releases by name, so <span className="dg-mono">01-horizon.wav</span> in the sheet needs a file called <span className="dg-mono">01-horizon.wav</span>.</p><p className="dg-bulk-count"><b>{Object.keys(files).length}</b> files added · <b>{tasks.length}</b> matched and waiting to upload</p></div><BulkDrop label="Drop artwork and audio files" hint="JPG or PNG artwork · WAV or FLAC audio" accept="image/*,audio/*,.wav,.flac" multiple folder onFiles={addFiles} icon={UploadIcon} /></section>}
      {step === 2 && sendResult && <section className="dg-panel dg-bulk-done"><CheckCircle2 /><div><h2>{sendResult.sent} {sendResult.sent === 1 ? 'release' : 'releases'} sent to The Record Base</h2><p>They’re in TRB’s review queue now, and each one has a pre-save page ready to share.{sendResult.results.some(row => !row.sent) ? ' Some weren’t sent:' : ''}</p>{sendResult.results.some(row => !row.sent) && <ul className="dg-bulk-issues">{sendResult.results.filter(row => !row.sent).map(row => <li key={row.release_id}><CircleAlert /><b>{row.title || 'Release'}</b>&nbsp;— {row.error}</li>)}</ul>}<div className="dg-actions">{presavesPath && <Link className="dg-button" to={presavesPath}><Megaphone /> Open pre-save pages</Link>}{waiting.length > 0 && <button className="dg-secondary" onClick={() => setStep(1)}>Add the missing files</button>}<button className="dg-secondary" onClick={restart}>Upload another spreadsheet</button></div></div></section>}
      <section className="dg-panel"><header><div><h2>{detail.file_name}</h2><p>{detail.releases.length} releases · created {shortDate(detail.created_at)}</p></div>{step === 1 && <div className="dg-actions"><button className="dg-secondary" disabled={!tasks.length || !!busy} onClick={uploadAll}><UploadIcon /> Upload {tasks.length || ''} {tasks.length === 1 ? 'file' : 'files'}</button><button className="dg-button" disabled={!ready.length || !!busy} onClick={send}><Send /> Send {ready.length || ''} to TRB</button></div>}</header><BulkFiles detail={detail} files={files} progress={progress} /></section>
      {step === 1 && waiting.length > 0 && ready.length > 0 && <p className="dg-bulk-foot">{ready.length} {ready.length === 1 ? 'release is' : 'releases are'} complete and can be sent now. The other {waiting.length} stay as drafts until their files are added.</p>}
      {step === 1 && <button type="button" className="dg-bulk-back" onClick={restart}>Start a different spreadsheet</button>}
    </>}
    {step === 0 && history.length > 0 && <section className="dg-panel"><header><div><h2>Earlier uploads</h2><p>Pick one up where you left off</p></div></header><div className="dg-table-scroll"><table className="dg-table"><thead><tr><th>Spreadsheet</th><th>Uploaded</th><th className="num">Releases</th><th>Progress</th><th /></tr></thead><tbody>{history.map(row => <tr key={row.id}><td><b>{row.file_name}</b><br /><small>{row.created_by_name || 'Label staff'}</small></td><td>{shortDate(row.created_at)}</td><td className="num">{row.release_count}</td><td>{Object.entries(row.counts || {}).map(([state, count]) => <em key={state} className={state === 'sent' ? 'ok' : ''}>{count} {state === 'needs_files' ? 'need files' : state}</em>)}</td><td className="num"><button className="dg-link" onClick={() => resume(row.id)}>{(row.counts?.needs_files || row.counts?.ready) ? 'Continue' : 'View'} <ChevronRight /></button></td></tr>)}</tbody></table></div></section>}
  </>;
}

const liveBulkApi = {
  preview: file => dg.previewBulkUpload(file).then(r => r.data),
  create: file => dg.createBulkUpload(file).then(r => r.data),
  detail: id => dg.getBulkUpload(id).then(r => r.data),
  history: () => dg.getBulkUploads().then(r => r.data.data || []),
  artwork: (id, file, onProgress) => dg.uploadBulkArtwork(id, file, onProgress),
  audio: (id, track, file, onProgress) => dg.uploadBulkAudio(id, track, file, onProgress),
  send: ids => dg.sendBulkReleases(ids).then(r => r.data),
};

function WorkspaceBulkUpload() {
  const nav = useNavigate(); const location = useLocation(); const basePath = workspaceBase(location.pathname);
  const { session, failed } = useWorkspaceSession();
  if (failed) return <Navigate to="/admin" replace />;
  if (!session) return <div className="dg-loading"><div /></div>;
  if (isArtistAccount(session.user) || !tenantCan(session.user, 'releases:approve')) return <Navigate to={basePath} replace />;
  return <WorkspaceShell {...session} basePath={basePath} active="bulk" onLogout={() => dg.logout().then(() => nav('/'))}>
    <DemoHeader eyebrow="CATALOG IMPORT" title="Bulk upload" description="Bring in a whole catalog at once: one spreadsheet, then the artwork and audio. Releases you send count as label-approved and go straight to TRB’s review queue." />
    <BulkUploadFlow api={liveBulkApi} presavesPath={`${basePath}/presaves`} />
  </WorkspaceShell>;
}

const demoBulkPlan = {
  release_count: 4, track_count: 9, ready_count: 3, error_count: 1, yearly_limit: 5000, yearly_used: 412, yearly_remaining: 4588,
  releases: [
    { key: 'a', title: 'Horizon', artists: ['June Park'], release_date: '2027-03-06', artwork_file: 'horizon-cover.jpg', upc: '', artist_account: { name: 'June Park' }, errors: [], warnings: [], tracks: [{ number: 1, title: 'Horizon', audio_file: '01-horizon.wav', isrc: '', explicit: false, writers: [{ name: 'June Park' }] }, { number: 2, title: 'Low Tide', audio_file: '02-low-tide.wav', isrc: '', explicit: false, writers: [{ name: 'June Park' }, { name: 'Ava Ruiz' }] }, { number: 3, title: 'Weathervane', audio_file: '03-weathervane.wav', isrc: '', explicit: true, writers: [{ name: 'June Park' }] }] },
    { key: 'b', title: 'Signal Fires', artists: ['The Coastline'], release_date: '2027-03-20', artwork_file: 'signal-fires.png', upc: '196871234600', artist_account: { name: 'The Coastline' }, errors: [], warnings: [], tracks: [{ number: 1, title: 'Signal Fires', audio_file: 'signal-fires.wav', isrc: 'QZK6P2700101', explicit: false, writers: [{ name: 'Sam Reyes' }] }, { number: 2, title: 'Signal Fires (Acoustic)', audio_file: 'signal-fires-acoustic.wav', isrc: '', explicit: false, writers: [{ name: 'Sam Reyes' }] }] },
    { key: 'c', title: 'Northern Lights', artists: ['Mira North'], release_date: '2027-04-03', artwork_file: 'northern-lights.jpg', upc: '', artist_account: null, errors: [], warnings: ['No artist account uses mira@example.com; the release will stay in the label catalog'], tracks: [{ number: 1, title: 'Northern Lights', audio_file: 'northern-lights.wav', isrc: '', explicit: false, writers: [{ name: 'Mira North' }] }, { number: 2, title: 'Polar', audio_file: 'polar.wav', isrc: '', explicit: false, writers: [{ name: 'Mira North' }] }] },
    { key: 'd', title: 'Slow Motion', artists: ['Arden Vale'], release_date: '04/31/2027', artwork_file: 'slow-motion.jpg', upc: '', artist_account: null, errors: ['Release date “04/31/2027” isn’t a date (use YYYY-MM-DD)', 'Track 2 needs a songwriter, composer or lyricist'], warnings: [], tracks: [{ number: 1, title: 'Slow Motion', audio_file: 'slow-motion.wav', isrc: '', explicit: false, writers: [{ name: 'Arden Vale' }] }, { number: 2, title: 'Afterglow', audio_file: 'afterglow.wav', isrc: '', explicit: false, writers: [] }] },
  ],
};

function useDemoBulkApi() {
  return useMemo(() => {
    let detail = null; let history = [{ id: 'demo-old', file_name: 'northline-winter-catalog.csv', created_at: '2026-11-14T15:00:00Z', created_by_name: 'Maya Chen', release_count: 12, counts: { sent: 12 } }];
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const refresh = () => { detail = { ...detail, releases: detail.releases.map(release => ({ ...release, state: release.state === 'sent' ? 'sent' : release.artwork_uploaded && release.tracks.every(track => track.uploaded) ? 'ready' : 'needs_files' })) }; return detail; };
    const fakeProgress = async onProgress => { for (let i = 1; i <= 5; i += 1) { await wait(140); onProgress(i / 5); } };
    return {
      template: () => { const rows = [BULK_TEMPLATE_HEADERS_DEMO, ...BULK_TEMPLATE_ROWS_DEMO]; const url = URL.createObjectURL(new Blob([rows.map(row => row.join(',')).join('\n')], { type: 'text/csv' })); const a = document.createElement('a'); a.href = url; a.download = 'distrogrid-bulk-upload-template.csv'; a.click(); URL.revokeObjectURL(url); },
      preview: async () => { await wait(500); return demoBulkPlan; },
      create: async () => { await wait(600); detail = { id: 'demo-new', file_name: 'northline-spring-catalog.csv', created_at: new Date().toISOString(), releases: demoBulkPlan.releases.filter(row => !row.errors.length).map((row, index) => ({ release_id: `demo-bulk-${index}`, title: row.title, artists: row.artists, release_date: row.release_date, artwork_file: row.artwork_file, artwork_uploaded: false, state: 'needs_files', tracks: row.tracks.map(track => ({ number: track.number, title: track.title, audio_file: track.audio_file, uploaded: false })) })) }; history = [{ id: 'demo-new', file_name: detail.file_name, created_at: detail.created_at, created_by_name: 'Maya Chen', release_count: 3, counts: { needs_files: 3 } }, ...history]; return { import_id: 'demo-new', created: detail.releases, failed: [], skipped: 1 }; },
      detail: async id => { if (id === 'demo-old') return { id, file_name: 'northline-winter-catalog.csv', created_at: '2026-11-14T15:00:00Z', releases: [['First Frost', 'Low Season'], ['Ember', 'June Park'], ['Static Bloom (Remixes)', 'The Coastline']].map(([title, artist], i) => ({ release_id: `old-${i}`, title, artists: [artist], release_date: '2026-12-12', state: 'sent', tracks: [], artwork_uploaded: true })) }; return refresh(); },
      history: async () => history,
      artwork: async (id, _file, onProgress) => { await fakeProgress(onProgress); detail.releases = detail.releases.map(release => release.release_id === id ? { ...release, artwork_uploaded: true } : release); },
      audio: async (id, number, _file, onProgress) => { await fakeProgress(onProgress); detail.releases = detail.releases.map(release => release.release_id === id ? { ...release, tracks: release.tracks.map(track => track.number === number ? { ...track, uploaded: true } : track) } : release); },
      send: async ids => { await wait(700); const sent = new Set(ids); detail.releases = detail.releases.map(release => sent.has(release.release_id) ? { ...release, state: 'sent' } : release); history = history.map(row => row.id === 'demo-new' ? { ...row, counts: { sent: ids.length, ...(3 - ids.length ? { needs_files: 3 - ids.length } : {}) } } : row); return { sent: ids.length, results: detail.releases.filter(release => sent.has(release.release_id)).map(release => ({ release_id: release.release_id, title: release.title, sent: true })) }; },
    };
  }, []);
}

const BULK_TEMPLATE_HEADERS_DEMO = ['release_title', 'release_artist', 'release_date', 'genre', 'label_name', 'upc', 'release_format', 'language', 'p_line', 'c_line', 'artwork_file', 'artist_email', 'track_number', 'track_title', 'featured_artists', 'isrc', 'audio_file', 'explicit', 'songwriters', 'composers', 'lyricists', 'producers'];
const BULK_TEMPLATE_ROWS_DEMO = [
  ['Horizon', 'June Park', '2027-03-06', 'Pop', '', '', 'EP', 'English', '2027 Northline Music', '2027 Northline Music', 'horizon-cover.jpg', 'june@example.com', '1', 'Horizon', '', '', '01-horizon.wav', 'no', 'June Park', '', '', 'Leo Grant'],
  ['Horizon', 'June Park', '2027-03-06', 'Pop', '', '', 'EP', 'English', '2027 Northline Music', '2027 Northline Music', 'horizon-cover.jpg', 'june@example.com', '2', 'Low Tide', 'The Coastline', '', '02-low-tide.wav', 'no', 'June Park; Ava Ruiz', '', '', ''],
];

function DemoBulkUpload() {
  const api = useDemoBulkApi();
  return <>
    <DemoHeader eyebrow="CATALOG IMPORT" title="Bulk upload" description="Bring in a whole catalog at once: one spreadsheet, then the artwork and audio. Releases you send count as label-approved and go straight to TRB’s review queue." />
    <DemoBulkFileHelper />
    <BulkUploadFlow api={api} demo presavesPath="/demo/presaves" />
  </>;
}

function DemoBulkFileHelper() {
  // In the demo, offer the sample files so the matching step can be tried without real audio.
  const add = () => {
    const names = demoBulkPlan.releases.filter(row => !row.errors.length).flatMap(row => [row.artwork_file, ...row.tracks.map(track => track.audio_file)]);
    const input = document.querySelector('.dg-bulk-drop input[multiple]');
    if (!input) return;
    const transfer = new DataTransfer(); names.forEach(name => transfer.items.add(new File(['demo'], name)));
    input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  return <div className="dg-bulk-demohelp"><span>Demo</span><p>No real files are uploaded here. After creating the drafts, use <button type="button" className="dg-link" onClick={add}>add the sample files</button> to see them matched to each release.</p></div>;
}

/* ------------------------------------------------------------------------ */
/* Pre-save pages.                                                          */
/* ------------------------------------------------------------------------ */

const PRESAVE_STORES = [['spotify', 'Spotify'], ['apple_music', 'Apple Music'], ['youtube_music', 'YouTube Music'], ['amazon_music', 'Amazon Music'], ['deezer', 'Deezer'], ['tidal', 'TIDAL'], ['soundcloud', 'SoundCloud']];
const storeName = key => (PRESAVE_STORES.find(([id]) => id === key) || [key, key])[1];
const longDate = value => value ? new Date(`${String(value).slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '';
const daysUntil = value => Math.ceil((new Date(`${String(value).slice(0, 10)}T00:00:00`) - new Date()) / 86400000);

function PresaveEditor({ page, onSave, onCancel }) {
  const [description, setDescription] = useState(page.description || ''); const [links, setLinks] = useState(page.platform_links || {});
  const [saving, setSaving] = useState(false); const [error, setError] = useState('');
  const save = async e => { e.preventDefault(); setSaving(true); setError(''); try { await onSave({ description, platform_links: links }); } catch (err) { setError(errorText(err, 'Could not save the page.')); setSaving(false); } };
  return <form className="dg-presave-edit" onSubmit={save}>
    <label>Short message for fans<textarea rows="3" maxLength="600" value={description} placeholder="New single out March 6. Pre-save it now and it lands in your library on release day." onChange={e => setDescription(e.target.value)} /></label>
    <div className="dg-presave-linkgrid">{PRESAVE_STORES.map(([key, label]) => <label key={key}>{label}<input type="url" placeholder="https://" value={links[key] || ''} onChange={e => setLinks({ ...links, [key]: e.target.value })} /></label>)}</div>
    <small>Links TRB already has for the release are added automatically. Add or correct any link here; fans get them by email on release day.</small>
    {error && <p className="dg-error" role="alert">{error}</p>}
    <div className="dg-actions"><button className="dg-button" disabled={saving}>{saving ? 'Saving…' : 'Save page'}</button><button type="button" className="dg-secondary" onClick={onCancel}>Cancel</button></div>
  </form>;
}

function PresaveCard({ page, staff, demo, spotify, onUpdate, onCopy, copied, fansUrl }) {
  const [editing, setEditing] = useState(false);
  const days = daysUntil(page.release_date);
  const phase = !page.active ? 'Off' : page.phase === 'pre_save' ? (days <= 1 ? 'Out tomorrow' : `Out in ${days} days`) : 'Out now';
  return <article className={`dg-panel dg-presave-card${page.active ? '' : ' off'}`}>
    <div className="dg-presave-top">
      <div className="dg-presave-art">{page.artwork_url ? <img src={page.artwork_url} alt="" /> : <Music2 />}</div>
      <div className="dg-presave-meta"><b>{page.title}</b><small>{page.artist_name}</small><span><CalendarDays /> {longDate(page.release_date)}</span></div>
      <em className={page.active && page.phase === 'pre_save' ? 'ok' : page.active ? 'live' : ''}>{phase}</em>
    </div>
    {spotify ? <div className="dg-presave-stats"><span><b>{page.fans.toLocaleString()}</b>fans signed up</span><span><b>{page.spotify_connected.toLocaleString()}</b>Spotify pre-saves</span><span><b>{page.spotify_saved.toLocaleString()}</b>saved on release day</span></div>
      : <div className="dg-presave-stats two"><span><b>{page.fans.toLocaleString()}</b>fans on the release list</span><span><b>{Object.keys(page.platform_links || {}).length}</b>store links for the release-day email</span></div>}
    <div className="dg-presave-url"><span className="dg-mono">{page.url.replace(/^https:\/\//, '')}</span><button type="button" onClick={() => onCopy(page)}>{copied ? <><Check /> Copied</> : <><Copy /> Copy link</>}</button><a href={demo ? '/demo/p/horizon' : page.url} target={demo ? undefined : '_blank'} rel="noreferrer"><ExternalLink /> Open</a></div>
    {Object.keys(page.platform_links || {}).length > 0 && <div className="dg-presave-stores">{Object.keys(page.platform_links).map(key => <span key={key}>{storeName(key)}</span>)}</div>}
    {staff && !editing && <div className="dg-presave-actions"><button type="button" className="dg-link" onClick={() => setEditing(true)}><PencilLine /> Edit page</button>{demo ? <button type="button" className="dg-link" onClick={() => onUpdate(page, { downloadFans: true })}><Download /> Fan list</button> : <a className="dg-link" href={fansUrl(page)}><Download /> Fan list</a>}<button type="button" className="dg-link" onClick={() => onUpdate(page, { active: !page.active })}>{page.active ? 'Turn page off' : 'Turn page on'}</button></div>}
    {editing && <PresaveEditor page={page} onCancel={() => setEditing(false)} onSave={async changes => { await onUpdate(page, changes); setEditing(false); }} />}
  </article>;
}

function PresaveBoard({ data, staff, artist, demo = false, onCreate, onUpdate, fansUrl = page => dg.presaveFansUrl(page.id) }) {
  const [choice, setChoice] = useState(''); const [copied, setCopied] = useState(''); const [message, setMessage] = useState(''); const [creating, setCreating] = useState(false);
  const copy = page => { navigator.clipboard?.writeText(page.url).catch(() => {}); setCopied(page.id); setTimeout(() => setCopied(''), 1800); };
  const create = async () => { if (!choice) return; setCreating(true); setMessage(''); try { await onCreate(choice); setChoice(''); } catch (err) { setMessage(errorText(err, 'Could not create the page.')); } finally { setCreating(false); } };
  const pages = data.data || [];
  return <>
    <div className="dg-kpis"><Kpi label="Pre-save pages" value={pages.filter(page => page.active).length} note={`${pages.filter(page => page.phase === 'pre_save' && page.active).length} before release`} icon={Megaphone} /><Kpi label="Fans signed up" value={data.totals.fans.toLocaleString()} note="Emailed on release day" icon={Mail} />{data.spotify_ready ? <><Kpi label="Spotify pre-saves" value={data.totals.spotify_connected.toLocaleString()} note="Saved to libraries automatically" icon={Music2} /><Kpi label="Saved on release day" value={data.totals.spotify_saved.toLocaleString()} note="Added to fans’ Spotify libraries" icon={CheckCircle2} /></> : <><Kpi label="Out now" value={pages.filter(page => page.active && page.phase === 'out_now').length} note="Pages showing store links" icon={CheckCircle2} /><Kpi label="Need store links" value={pages.filter(page => page.active && !Object.keys(page.platform_links || {}).length).length} note="Add links so the email can go out" icon={CircleAlert} /></>}</div>
    {message && <div className="dg-notice" role="alert">{message}</div>}
    {(data.available_releases || []).length > 0 && <section className="dg-panel dg-presave-create"><div><h2>Make a page for another release</h2><p>{artist ? 'Your approved releases without a page yet.' : 'Approved releases without a page yet. New approvals get one automatically.'}</p></div><select value={choice} onChange={e => setChoice(e.target.value)} aria-label="Release"><option value="">Choose a release…</option>{data.available_releases.map(row => <option key={row.release_id} value={row.release_id}>{row.title} — {(row.artists || []).join(', ')}{row.release_date ? ` · ${shortDate(row.release_date)}` : ''}</option>)}</select><button className="dg-button" disabled={!choice || creating} onClick={create}><Plus /> {creating ? 'Creating…' : 'Create page'}</button></section>}
    {pages.length ? <div className="dg-presave-grid">{pages.map(page => <PresaveCard key={page.id} page={page} staff={staff} demo={demo} spotify={data.spotify_ready} copied={copied === page.id} onCopy={copy} fansUrl={fansUrl} onUpdate={async (target, changes) => { try { await onUpdate(target, changes); } catch (err) { setMessage(errorText(err, 'Could not update the page.')); throw err; } }} />)}</div>
      : <section className="dg-panel dg-empty"><Megaphone /><b>No pre-save pages yet</b><p>{artist ? 'When your label approves a release, its pre-save page appears here with a link to share.' : 'Every release your label approves gets a branded pre-save page. Share the link before release day and fans get an email with the store links the moment it’s out.'}</p></section>}
  </>;
}

function WorkspacePresaves() {
  const nav = useNavigate(); const location = useLocation(); const basePath = workspaceBase(location.pathname);
  const { session, failed } = useWorkspaceSession();
  const [data, setData] = useState(null); const [error, setError] = useState('');
  const load = useCallback(() => dg.getPresaves().then(({ data: result }) => setData(result)).catch(err => setError(errorText(err, 'Could not load pre-save pages.'))), []);
  useEffect(() => { if (session) load(); }, [session, load]);
  if (failed) return <Navigate to="/login" replace />;
  if (!session) return <div className="dg-loading"><div /></div>;
  const artist = isArtistAccount(session.user); const staff = !artist && tenantCan(session.user, 'releases:approve');
  return <WorkspaceShell {...session} basePath={basePath} active="presaves" onLogout={() => dg.logout().then(() => nav('/'))}>
    <DemoHeader eyebrow="RELEASE MARKETING" title="Pre-save pages" description={artist ? 'Share your release before it’s out. Fans join the release list and get an email with the store links on release day.' : 'Every approved release gets a page on your portal. Fans join the release list and get an email with the store links on release day.'} />
    {error && <div className="dg-notice" role="alert">{error}</div>}
    {!data && !error ? <div className="dg-panel dg-empty"><div className="dg-spinner" /><b>Loading pre-save pages…</b></div> : data && <PresaveBoard data={data} staff={staff} artist={artist} onCreate={async id => { await dg.createPresave(id); await load(); }} onUpdate={async (page, changes) => { await dg.updatePresave(page.id, changes); await load(); }} />}
  </WorkspaceShell>;
}

const demoPresaves = {
  spotify_ready: false,
  totals: { fans: 1187, spotify_connected: 0, spotify_saved: 0 },
  available_releases: [{ release_id: 'preview-3', title: 'Paper Planes', artists: ['Low Season'], release_date: '2026-09-27' }],
  data: [
    { id: 'p1', slug: 'june-park-horizon', title: 'Horizon', artist_name: 'June Park', release_date: '2027-03-06', artwork_url: '', active: true, phase: 'pre_save', description: 'New EP out March 6.', platform_links: {}, url: 'https://portal.northlinemusic.example/p/june-park-horizon', fans: 412, spotify_connected: 251, spotify_saved: 0 },
    { id: 'p2', slug: 'mira-north-lucid-hours', title: 'Lucid Hours', artist_name: 'Mira North', release_date: '2027-01-23', artwork_url: '', active: true, phase: 'pre_save', description: '', platform_links: {}, url: 'https://portal.northlinemusic.example/p/mira-north-lucid-hours', fans: 384, spotify_connected: 0, spotify_saved: 0 },
    { id: 'p3', slug: 'the-coastline-static-bloom', title: 'Static Bloom', artist_name: 'The Coastline', release_date: '2026-11-07', artwork_url: '', active: true, phase: 'out_now', description: '', platform_links: { spotify: 'https://open.spotify.com/album/0123456789abcdefABCDEF', apple_music: 'https://music.apple.com/us/album/static-bloom/1', youtube_music: 'https://music.youtube.com/playlist?list=demo' }, url: 'https://portal.northlinemusic.example/p/the-coastline-static-bloom', fans: 391, spotify_connected: 391, spotify_saved: 391 },
  ],
};

function DemoPresaves({ artist = false }) {
  const [data, setData] = useState(() => artist ? { ...demoPresaves, available_releases: [], data: demoPresaves.data.filter(page => page.artist_name === 'June Park'), totals: { fans: 412, spotify_connected: 0, spotify_saved: 0 } } : demoPresaves);
  const [note, setNote] = useState('');
  const onCreate = async id => { const release = data.available_releases.find(row => row.release_id === id); setData(current => ({ ...current, available_releases: current.available_releases.filter(row => row.release_id !== id), data: [...current.data, { id: `p-${id}`, slug: 'low-season-paper-planes', title: release.title, artist_name: release.artists.join(', '), release_date: release.release_date, artwork_url: '', active: true, phase: 'out_now', description: '', platform_links: {}, url: 'https://portal.northlinemusic.example/p/low-season-paper-planes', fans: 0, spotify_connected: 0, spotify_saved: 0 }] })); };
  const onUpdate = async (page, changes) => {
    if (changes.downloadFans) { const rows = [['email', 'signed_up_at', 'spotify_pre_save'], ['fan.one@example.com', '2026-11-30', 'yes'], ['fan.two@example.com', '2026-12-01', 'no']]; const url = URL.createObjectURL(new Blob([rows.map(row => row.join(',')).join('\n')], { type: 'text/csv' })); const a = document.createElement('a'); a.href = url; a.download = `${page.slug}-fans-demo.csv`; a.click(); URL.revokeObjectURL(url); setNote('Sample fan list downloaded. Live pages export every fan who signed up.'); return; }
    setData(current => ({ ...current, data: current.data.map(row => row.id === page.id ? { ...row, ...changes, platform_links: changes.platform_links ? Object.fromEntries(Object.entries(changes.platform_links).filter(([, value]) => value)) : row.platform_links } : row) }));
  };
  return <>
    <DemoHeader eyebrow="RELEASE MARKETING" title="Pre-save pages" description={artist ? 'Share your release before it’s out. Fans join the release list and get an email with the store links on release day.' : 'Every approved release gets a page on your portal. Fans join the release list and get an email with the store links on release day.'} action={<Link className="dg-secondary" to="/demo/p/horizon"><Eye /> See the fan page</Link>} />
    {note && <div className="dg-notice" role="status">{note}</div>}
    <PresaveBoard data={data} staff={!artist} artist={artist} demo onCreate={onCreate} onUpdate={onUpdate} />
  </>;
}

const demoPublicPresave = { slug: 'horizon', title: 'Horizon', artist_name: 'June Park', release_date: '2027-03-06', artwork_url: '', description: 'Five new songs, written over one winter in Seattle. Out March 6.', platform_links: {}, phase: 'pre_save', spotify_presave_available: false, brand: { name: 'Northline Music', logo_url: '', primary_color: '#0070f3', accent_color: '#10b981' } };

function PresavePublic({ demo = false }) {
  const { slug } = useParams(); const [searchParams] = useSearchParams();
  const [page, setPage] = useState(demo ? demoPublicPresave : null); const [missing, setMissing] = useState(false);
  const [email, setEmail] = useState(''); const [consent, setConsent] = useState(false); const [stores, setStores] = useState([]);
  const [state, setState] = useState(''); const [message, setMessage] = useState(''); const [error, setError] = useState('');
  useEffect(() => { if (demo) return; dg.getPublicPresave(slug).then(({ data }) => setPage(data)).catch(() => setMissing(true)); }, [slug, demo]);
  useEffect(() => { if (!page) return; document.title = `${page.title} — ${page.artist_name}`; }, [page]);
  const spotifyNote = searchParams.get('spotify') === 'connected' ? 'You’re all set. It will be saved to your Spotify library on release day.' : searchParams.get('spotify_error') ? 'Spotify didn’t finish connecting. You can try again or join the email list instead.' : '';
  if (missing) return <div className="dg-fan"><main className="dg-fan-card dg-fan-missing"><Music2 /><h1>This page isn’t available</h1><p>The link may have changed or the release page was turned off.</p></main></div>;
  if (!page) return <div className="dg-loading"><div /></div>;
  const brandStyle = { ...(page.brand?.primary_color ? { '--dg-violet': page.brand.primary_color } : {}), ...(page.brand?.accent_color ? { '--dg-mint': page.brand.accent_color } : {}) };
  const upcoming = page.phase === 'pre_save'; const days = daysUntil(page.release_date);
  const spotify = async e => { e.preventDefault(); setError(''); if (!consent) { setError('Tick the box to let Spotify save this release for you.'); return; } setState('spotify'); if (demo) { setTimeout(() => { setState(''); setMessage('In a live page this opens Spotify to confirm. The release is saved to the fan’s library on release day.'); }, 600); return; } try { const { data } = await dg.startSpotifyPresave(page.slug, { email, consent }); window.location.assign(data.auth_url); } catch (err) { setState(''); setError(errorText(err, 'Spotify isn’t available right now. Join the email list instead.')); } };
  const join = async e => { e.preventDefault(); setError(''); setState('email'); if (demo) { setTimeout(() => { setState(''); setMessage('You’re on the list. We’ll email you the moment it’s out.'); }, 500); return; } try { const { data } = await dg.joinPresave(page.slug, { email, platforms: stores }); setMessage(data.message); } catch (err) { setError(errorText(err, 'Enter a valid email address.')); } finally { setState(''); } };
  const links = Object.entries(page.platform_links || {});
  return <div className="dg-fan" style={brandStyle}>
    <div className="dg-fan-glow" style={page.artwork_url ? { backgroundImage: `url(${page.artwork_url})` } : undefined} />
    <main className="dg-fan-card">
      <header className="dg-fan-brand">{page.brand?.logo_url ? <img src={page.brand.logo_url} alt={page.brand.name} /> : <b>{page.brand?.name}</b>}{demo && <Link to="/demo/presaves">Back to demo</Link>}</header>
      <div className="dg-fan-art">{page.artwork_url ? <img src={page.artwork_url} alt={`${page.title} cover art`} /> : <div className="dg-fan-art-empty"><Music2 /><span>{page.title}</span></div>}</div>
      <p className="dg-fan-artist">{page.artist_name}</p><h1>{page.title}</h1>
      <p className="dg-fan-date">{upcoming ? <><CalendarDays /> Out {longDate(page.release_date)}{days > 0 && <span>{days === 1 ? 'Tomorrow' : `${days} days`}</span>}</> : <><CheckCircle2 /> Out now</>}</p>
      {page.description && <p className="dg-fan-copy">{page.description}</p>}
      {(spotifyNote || message) && <div className="dg-fan-done" role="status"><CheckCircle2 />{spotifyNote || message}</div>}
      {!message && searchParams.get('spotify') !== 'connected' && <>
        {!upcoming && links.length > 0 && <div className="dg-fan-links">{links.map(([key, url]) => <a key={key} href={url} target="_blank" rel="noreferrer"><span>{storeName(key)}</span><b>{key === 'spotify' || key === 'apple_music' ? 'Play' : 'Listen'} <ArrowRight /></b></a>)}</div>}
        {(upcoming || !links.length) && <form className="dg-fan-form" onSubmit={page.spotify_presave_available ? spotify : join}>
          <label className="dg-fan-email"><span>Your email</span><input type="email" required value={email} placeholder="you@example.com" onChange={e => setEmail(e.target.value)} /></label>
          {page.spotify_presave_available ? <>
            <label className="dg-fan-consent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /><span>Save “{page.title}” to my Spotify library on release day</span></label>
            <button className="dg-fan-spotify" disabled={!!state}>{state === 'spotify' ? 'Opening Spotify…' : 'Pre-save on Spotify'}</button>
            <button type="button" className="dg-fan-alt" disabled={!!state || !email} onClick={join}>Just email me when it’s out</button>
          </> : <>
            <fieldset className="dg-fan-stores"><legend>Where do you listen? <small>Optional</small></legend>{PRESAVE_STORES.slice(0, 6).map(([key, label]) => <label key={key} className={stores.includes(key) ? 'on' : ''}><input type="checkbox" checked={stores.includes(key)} onChange={e => setStores(e.target.checked ? [...stores, key] : stores.filter(item => item !== key))} />{label}</label>)}</fieldset>
            <button className="dg-fan-spotify" disabled={!!state}>{state === 'email' ? 'Saving…' : upcoming ? 'Notify me on release day' : 'Email me the links'}</button>
          </>}
          {error && <p className="dg-fan-error" role="alert">{error}</p>}
        </form>}
      </>}
      <footer>Your email goes to {page.brand?.name || 'the label'} for news about this release. Unsubscribe any time.</footer>
    </main>
  </div>;
}


/* ------------------------------------------------------------------------ */
/* Payment required: unpaid self-serve portals pay through Stripe first.    */
/* ------------------------------------------------------------------------ */

function PaymentRequired({ session, demo = false }) {
  const [params] = useSearchParams();
  const returning = params.get('billing') === 'success';
  const [cycle, setCycle] = useState(session.tenant?.billing_cycle === 'annual' ? 'annual' : 'monthly');
  const planOptions = session.plan_options || [];
  const [plan, setPlan] = useState(session.tenant?.portal_plan);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [checking, setChecking] = useState(returning);
  const failed = session.payment_required === 'payment_failed';
  const ended = !failed && session.tenant?.subscription_status === 'canceled';
  const artist = isArtistAccount(session.user); const canPay = ['owner', 'admin'].includes(session.user?.role);
  const pickedOption = planOptions.find(row => row.key === plan);
  const prices = pickedOption ? { portal: pickedOption.prices[cycle], api: session.billing_prices?.[cycle]?.api } : (session.billing_prices?.[cycle] || {});
  const total = (prices.portal || 0) + (prices.api || 0);
  const monthlyTotal = ((pickedOption ? pickedOption.prices.monthly : session.billing_prices?.monthly?.portal) || 0) + ((session.billing_prices?.monthly?.api) || 0);
  const saving = cycle === 'annual' && monthlyTotal ? monthlyTotal * 12 - total : 0;
  const plans = [PLAN_NAME('portal', plan), PLAN_NAME('api', session.tenant?.api_plan)].filter(Boolean).join(' + ');
  useEffect(() => {
    if (!returning) return undefined;
    // Back from Stripe: confirm the subscription, then open the portal.
    let live = true; let tries = 0;
    const check = async () => {
      tries += 1;
      try { await dg.getBilling(); const { data } = await dg.getMe(); if (!data.payment_required) { window.location.replace(window.location.pathname); return; } } catch { /* keep trying */ }
      if (live && tries < 12) setTimeout(check, 2500); else if (live) setChecking(false);
    };
    check(); return () => { live = false; };
  }, [returning]);
  const pay = async () => {
    if (demo) { setError('Demo only: a live portal opens Stripe Checkout here, and the portal unlocks as soon as payment goes through.'); return; }
    setBusy(true); setError('');
    try {
      if (!failed && plan && plan !== session.tenant?.portal_plan) await dg.changePlan(plan, cycle);
      const { data } = failed ? await dg.openBillingPortal() : await dg.startBillingCheckout(cycle); window.location.assign(data.url);
    }
    catch (err) { setError(errorText(err, 'Could not open Stripe. Try again in a moment.')); setBusy(false); }
  };
  const signOut = () => demo ? window.location.assign('/demo') : dg.logout().finally(() => window.location.assign(artist ? '/login' : '/admin'));
  const company = session.tenant?.branding?.brand_name || session.tenant?.company_name || 'your label';
  return <div className="dg-auth dg-paywall"><main className="dg-auth-panel dg-paywall-card">
    <Brand />
    {checking ? <><div className="dg-spinner" /><h1>Confirming your payment…</h1><p>Stripe is finishing up. Your portal opens automatically in a few seconds.</p></>
    : artist ? <><small>PORTAL PAUSED</small><h1>This portal isn’t available right now.</h1><p>{company}’s DistroGrid subscription needs attention. Your releases and earnings are safe. Please contact your label; the portal opens again as soon as the account is paid.</p></>
    : <>
      <small>{failed ? 'PAYMENT FAILED' : ended ? 'SUBSCRIPTION ENDED' : 'ACTIVATE YOUR PORTAL'}</small>
      <h1>{failed ? 'Update your payment to keep going.' : ended ? 'Resubscribe to open your portal.' : 'Complete payment to open your portal.'}</h1>
      <p>{failed ? `Stripe couldn’t collect the last payment for ${company}. Update the card on file and the portal unlocks right away.` : ended ? `${company}’s subscription was cancelled. Your releases, artists, and data are still here. Subscribe again and you’ll be taken straight back in.` : `${company}’s portal is set up and ready. Start your subscription through Stripe and you’ll be taken straight in.`}</p>
      {returning && !checking && <div className="dg-notice" role="status">We’re still waiting for Stripe to confirm. If you completed checkout, refresh this page in a minute.</div>}
      {!failed && total > 0 && <div className="dg-paywall-plan">
        {canPay && planOptions.length > 1 && <div className="dg-billing-choice dg-paywall-plans" role="group" aria-label="Plan">{planOptions.map(option => <button key={option.key} type="button" className={plan === option.key ? 'active' : ''} onClick={() => setPlan(option.key)}>{option.name}</button>)}</div>}
        <div className="dg-billing-choice"><button type="button" className={cycle === 'monthly' ? 'active' : ''} onClick={() => setCycle('monthly')}>Monthly</button><button type="button" className={cycle === 'annual' ? 'active' : ''} onClick={() => setCycle('annual')}>Annual</button></div>
        <div className="dg-paywall-price"><span>{plans}</span><b>{money(total)}<small>/{cycle === 'annual' ? 'year' : 'month'}</small></b>{saving > 0 && <em>Save {money(saving)} a year</em>}</div>
      </div>}
      {canPay ? <button className="dg-button" disabled={busy} onClick={pay}><CreditCard /> {busy ? 'Opening Stripe…' : failed ? 'Update payment method' : 'Pay with Stripe'}</button>
        : <div className="dg-notice">Only the account owner or an admin can pay. Ask them to sign in and complete billing.</div>}
      {error && <p className="dg-error" role="alert">{error}</p>}
      <p className="dg-paywall-fine"><ShieldCheck /> Payments are processed securely by Stripe. Cancel any time from Billing.</p>
    </>}
    <button type="button" className="dg-back" onClick={signOut}>Sign out</button>
  </main></div>;
}
