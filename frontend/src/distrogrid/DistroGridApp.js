import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity, ArrowRight, BarChart3, Boxes, Check, CheckCircle2, ChevronRight,
  CircleAlert, Code2, FileAudio2, Globe2, Image, KeyRound, Layers3, LogOut, Menu,
  Music2, PencilLine, Plus, RadioTower, Search, Settings2, ShieldCheck, Sparkles, UserPlus, Users2, X,
} from 'lucide-react';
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
      "monthly": 79,
      "annual": 790,
      "artists": 50,
      "submissions": 250,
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
      "submissions": 2000,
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
  ['royalties:view','View statements and royalties'],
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
    <div className="dg-signal-grid"><div><ShieldCheck /><span><b>Rights checks</b><small>8 of 8 passed</small></span></div><div><FileAudio2 /><span><b>Audio preflight</b><small>Delivery ready</small></span></div><div><Sparkles /><span><b>Moderation confidence</b><small>94% · clean</small></span></div><div><RadioTower /><span><b>Store readiness</b><small>42 destinations</small></span></div></div>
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
    <section className="dg-section dg-white-label"><div><small>WHITE-LABEL EXPERIENCE</small><h2>Your company at every touchpoint.</h2><p>Artists sign in on your domain, work inside your branded portal, receive your emails, and download your statements. DistroGrid stays in the infrastructure layer.</p><ul><li><Globe2/> Custom domain with managed SSL status</li><li><Sparkles/> Logo, colors, typography, and portal copy</li><li><UserPlus/> Artist invitations and staff access policies</li><li><FileAudio2/> Branded release workflow and statements</li></ul><Link className="dg-button" to="/pricing">Compare portal plans <ArrowRight/></Link></div><div className="dg-brand-preview"><div className="dg-window-bar"><i/><i/><i/><span>portal.yourcompany.com/login</span></div><div className="dg-brand-preview-body"><span className="dg-preview-logo">YOUR COMPANY</span><small>ARTIST PORTAL</small><h3>Welcome back.</h3><label>Email address<span>artist@yourcompany.com</span></label><label>Password<span>••••••••••</span></label><span className="dg-preview-signin" aria-hidden="true">Sign in</span><p>Support and legal links use your tenant settings.</p></div></div></section>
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
    ['branding','/branding',Globe2,'Branding & domains','branding:manage'], ['settings','/settings',Settings2,'Settings',null],
  ].filter(([key, , , , permission, product])=>(!permission||tenantCan(user,permission))&&(!product||!!entitlements?.api_plan)&&(!isArtistAccount(user)||!['catalog','delivery','api','branding'].includes(key)));
  return <div className="dg-workspace"><aside><Brand/>{demo&&<span className="dg-demo-account-label">Demo account</span>}<nav>{items.map(([key,path,Icon,label])=><Link key={key} className={`${active===key?'active ':''}nav-${key}`.trim()} to={`${basePath}${path}`}><Icon/>{label}</Link>)}<a className="dg-workspace-docs" href="https://distrogrid.therecordbase.com/docs" target="_blank" rel="noreferrer"><Code2/> API documentation</a></nav><div className="dg-account"><span>{(user?.name||'DG').slice(0,2).toUpperCase()}</span><div><b>{user?.name}</b><small>{demo?'Demo account':tenant?.company_name}</small></div><button onClick={onLogout}><LogOut/></button></div></aside><main><div className="dg-mobile-resources"><a href="https://distrogrid.therecordbase.com/docs" target="_blank" rel="noreferrer">API documentation</a>{tenantCan(user,"api:manage")&&entitlements?.api_plan&&<Link to={`${basePath}/api`}>API &amp; webhooks</Link>}</div>{children}</main></div>;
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

function WorkspaceOverview({ session, releases, onLogout, preview = false, basePath='/workspace' }) {
  const counts={review:releases.filter(r=>r.status==='label_review').length,moderation:releases.filter(r=>['PENDING','PROCESSING','REVIEW'].includes(r.moderation_status)).length,live:releases.filter(r=>r.status==='live').length};
  const canWrite=canCreateRelease(session.user);
  const limits=session.entitlements?.limits||{};
  const planLabel=value=>value?value.replaceAll('_',' ').replace(/\b\w/g,letter=>letter.toUpperCase()):'Not included';
  const health = preview
    ? [['Domain & SSL','Verified'],['Branded email','Healthy'],['quality review','Operational'],['Delivery provider','Operational']]
    : [['Domain & SSL','Needs configuration'],['Branded email','SPF / DKIM pending'],['quality review','Operational'],['Delivery provider','Operational']];
  const includedFeatures=[...new Set([...(session.entitlements?.portal_features||[]),...(session.entitlements?.api_features||[])])];
  return <WorkspaceShell {...session} onLogout={onLogout} basePath={basePath} active="overview" demo={preview}><div className="dg-work-head"><div><small>{session.tenant.company_name.toUpperCase()}</small><h1>Good morning, {session.user.name?.split(' ')[0]}.</h1><p>Here’s what needs attention across your release operation.</p></div>{canWrite&&<Link className="dg-button" to={`${basePath}/releases/new`}><Plus/> New release</Link>}</div>{preview&&<div className="dg-preview-note"><span>Demo account</span><p>Explore every area using representative catalog and operations data. Nothing here affects a live tenant.</p></div>}<section className="dg-entitlement-card"><div><small>ACCOUNT PLAN</small><h2>{session.entitlements?.portal_plan?`${planLabel(session.entitlements.portal_plan)} portal`:'Portal not included'}{session.entitlements?.api_plan?` · ${planLabel(session.entitlements.api_plan)} API`:''}</h2><p>Current account limits are applied to roster, staff access, and API usage.</p></div><div className="dg-entitlement-limits">{session.entitlements?.portal_plan&&<><span><b>{limits.artists??'Custom'}</b><small>active artists</small></span><span><b>{limits.staff??'Unlimited'}</b><small>staff seats</small></span></>}{session.entitlements?.api_plan&&<><span><b>{limits.api_requests_per_month?.toLocaleString()??'Custom'}</b><small>API requests / month</small></span><span><b>{limits.api_keys??'Custom'}</b><small>API keys</small></span><span><b>{limits.webhook_endpoints??'Custom'}</b><small>webhook endpoints</small></span></>}</div><div className="dg-entitlement-access"><small>INCLUDED WORKFLOW</small><div>{(includedFeatures||[]).map(feature=><span key={feature}>{planFeatureLabels[feature]||feature}</span>)}</div></div></section>{!preview&&<PlanTools session={session}/>}<div className="dg-kpis"><article><span>Active releases</span><b>{releases.length}</b><small><Activity/> Canonical catalog</small></article><article><span>Awaiting label review</span><b>{counts.review}</b><small><CircleAlert/> Your team’s action</small></article><article><span>In quality review</span><b>{counts.moderation}</b><small><ShieldCheck/> Checks run automatically; staff approves</small></article><article><span>Live releases</span><b>{counts.live}</b><small><RadioTower/> Store-level status</small></article></div><div className="dg-work-grid"><section className="dg-panel"><header><div><h2>Release operations</h2><p>Latest tenant activity</p></div><Link to={`${basePath}/releases`}>View all</Link></header><div className="dg-release-table"><div className="head"><span>Release</span><span>Label state</span><span>quality review</span><span>Delivery</span></div>{releases.slice(0,6).map(r=><Link to={`${basePath}/releases/${r.id}`} key={r.id}><span><i>{(r.title||'R').slice(0,2).toUpperCase()}</i><b>{r.title}<small>{(r.primary_artists||[]).join(', ')}</small></b></span><span className="dg-pill">{r.distrogrid_label_status||'draft'}</span><span className="dg-pill">{r.moderation_status||'not started'}</span><span>{r.delivery_status||'not submitted'} <ChevronRight/></span></Link>)}{!releases.length&&<div className="dg-empty"><FileAudio2/><b>No releases yet</b><p>Create your first canonical release record.</p></div>}</div></section><aside className="dg-panel dg-health"><header><div><h2>Operational health</h2><p>Tenant readiness</p></div><b className="dg-pill green">Operational</b></header>{health.map(([a,b],i)=><div key={a}><i className={!preview&&i<2?'warn':''}/><span><b>{a}</b><small>{b}</small></span></div>)}</aside></div></WorkspaceShell>;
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
  useEffect(()=>{Promise.all([dg.getMe(),dg.getReleases()]).then(([me,list])=>{setSession(me.data);setReleases(list.data.data||[])})},[]);
  if(!session)return <div className="dg-loading"><div/></div>;
  if(basePath.startsWith('/admin')&&isArtistAccount(session.user))return <Navigate to="/workspace/releases" replace/>;
  const artistAccount=isArtistAccount(session.user);
  const canWrite=canCreateRelease(session.user);
  const queue=artistAccount?releases:releases.filter(r=>r.distrogrid_label_status==='submitted');
  const title=artistAccount?'Releases':'Release queue';
  const description=artistAccount?'Create a release, upload artwork and audio, then submit it to your label.':'Review artist submissions, request changes, approve for quality review, or reject with a reason.';
  return <WorkspaceShell {...session} basePath={basePath} active="releases" onLogout={()=>dg.logout().then(()=>nav('/'))}><DemoHeader eyebrow={artistAccount?'RELEASE WORKSPACE':'LABEL REVIEW'} title={title} description={description} action={canWrite?<Link className="dg-button" to={`${basePath}/releases/new`}><Plus/>New release</Link>:null}/><section className="dg-panel dg-demo-table"><header><div><h2>{artistAccount?'Your releases':'Awaiting your decision'}</h2><p>{queue.length} release{queue.length===1?'':'s'}</p></div></header><div className="dg-release-table"><div className="head"><span>Release</span><span>Label state</span><span>quality review</span><span>Delivery</span></div>{queue.map(r=><Link to={`${basePath}/releases/${r.id}`} key={r.id}><span><i>{(r.title||'R').slice(0,2).toUpperCase()}</i><b>{r.title}<small>{(r.primary_artists||[]).join(', ')}</small></b></span><span className="dg-pill">{r.distrogrid_label_status||'draft'}</span><span className="dg-pill">{r.moderation_status||'not started'}</span><span>{r.delivery_status||'not submitted'} <ChevronRight/></span></Link>)}{!queue.length&&<div className="dg-empty"><FileAudio2/><b>{artistAccount?'No releases yet':'Queue is clear'}</b><p>{artistAccount?'Start with metadata, then add artwork and audio.':'New artist submissions will appear here for review.'}</p></div>}</div></section></WorkspaceShell>;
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
  const invite=async e=>{e.preventDefault();setMessage('');try{const {data}=await dg.createInvitation(form);const url=`https://distrogrid.therecordbase.com/${session.tenant.portal_slug}/signup?invite=${encodeURIComponent(data.token)}`;setInviteUrl(url);setMessage('Invitation created. Copy the one-time link below.');setForm({name:'',email:'',role:'artist',permissions:rolePermissionDefaults.artist});await load()}catch(err){setMessage(err.response?.data?.detail||'Could not create invitation.')}};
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
  const nav=useNavigate(); const location=useLocation(); const basePath=location.pathname.startsWith('/admin/workspace')?'/admin/workspace':'/workspace'; const [session,setSession]=useState(); const [form,setForm]=useState({brand_name:'',logo_url:'',primary_color:'#6D5DFB',accent_color:'#38E8C6',typography:'Inter',support_email:'',portal_copy:''}); const [portalSlug,setPortalSlug]=useState(''); const [customDomain,setCustomDomain]=useState(''); const [message,setMessage]=useState(''); const [checkingDomain,setCheckingDomain]=useState(false); const [logoUploading,setLogoUploading]=useState(false);
  useEffect(()=>{dg.getMe().then(({data})=>{setSession(data);setPortalSlug(data.tenant.portal_slug||'');setForm(current=>({...current,...(data.tenant.branding||{})}))})},[]);
  const save=async e=>{e.preventDefault();setMessage('');try{await dg.updateBranding(form);const {data}=await dg.updatePortalSlug(portalSlug);setPortalSlug(data.portal_slug);setSession(current=>({...current,tenant:{...current.tenant,portal_slug:data.portal_slug}}));if(session.tenant.portal_slug!==data.portal_slug){const pathname=window.location.pathname;const legacyPrefix=pathname.match(/^\/distrogrid\/[^/]+/)?.[0];const previousSlug=session.tenant.portal_slug;const oldPrefix=legacyPrefix||(previousSlug?`/${previousSlug}`:null);const newPrefix=legacyPrefix?`/distrogrid/${data.portal_slug}`:`/${data.portal_slug}`;const nextPath=oldPrefix?pathname.replace(oldPrefix,newPrefix):`${newPrefix}${pathname}`;window.location.assign(nextPath+window.location.search);return}setMessage('Branding and portal URL saved.')}catch(err){setMessage(err.response?.data?.detail||'Could not save portal settings.')}};
  const requestDomain=async e=>{e.preventDefault();setMessage('');try{const {data}=await dg.requestPortalDomain(customDomain);setMessage(data.message||`${data.hostname} is waiting for DNS.`);setCustomDomain('');const {data:updated}=await dg.getMe();setSession(updated)}catch(err){setMessage(err.response?.data?.detail||'Could not request this domain.')}};
  const checkDomain=async hostname=>{setCheckingDomain(true);setMessage('');try{const {data}=await dg.checkPortalDomain(hostname);setMessage(data.message||'DNS verification has been queued.');const {data:updated}=await dg.getMe();setSession(updated)}catch(err){setMessage(err.response?.data?.detail||'Could not check this domain.')}finally{setCheckingDomain(false)}};
  const uploadLogo=async file=>{if(!file)return;setLogoUploading(true);setMessage('');try{const {data}=await dg.uploadBrandingLogo(file);setForm(current=>({...current,logo_url:data.url}));setSession(current=>({...current,tenant:{...current.tenant,branding:data.branding||{...(current.tenant.branding||{}),logo_url:data.url}}}));setMessage('Portal logo uploaded. It is ready for your sign-in and workspace screens.')}catch(err){setMessage(err.response?.data?.detail||'Could not upload this logo.')}finally{setLogoUploading(false)}};
  if(!session)return <div className="dg-loading"><div/></div>; if(!tenantCan(session.user,'branding:manage'))return <Navigate to={basePath} replace/>;
  const slug=session.tenant.portal_slug||portalSlug;
  const platformBase=slug?`https://distrogrid.therecordbase.com/${slug}`:'Portal route will be assigned';
  const domains=(session.tenant.domains||[]).filter(domain=>domain?.status!=='disabled');
  const requestedDomain=[...domains].reverse().find(domain=>domain.hostname===session.tenant.primary_domain)||[...domains].reverse()[0];
  const instructions=requestedDomain?.instructions||{hostname:requestedDomain?.hostname,record_type:'CNAME',record_name:requestedDomain?.hostname,record_target:'wl.therecordbase.com'};
  const customBase=session.tenant.primary_domain?`https://${session.tenant.primary_domain}`:platformBase;
  const domainState=!requestedDomain?'Platform URL ready':requestedDomain.status==='verified'?'Secure & live':requestedDomain.certificate_status==='provisioning'?'Issuing certificate':requestedDomain.certificate_status==='retrying'?'Retrying certificate':'Waiting for CNAME';
  return <WorkspaceShell {...session} basePath={basePath} active="branding" onLogout={()=>dg.logout().then(()=>nav('/'))}><DemoHeader eyebrow="WHITE-LABEL PORTAL" title="Branding & domains" description="Set your portal URL, custom domain, and the identity artists and staff see."/>{message&&<div className="dg-notice">{message}</div>}<div className="dg-demo-two dg-live-settings"><section className="dg-panel dg-demo-brand"><h2>Portal identity</h2><form onSubmit={save} className="dg-stack-form"><label>Brand name<input value={form.brand_name} onChange={e=>setForm({...form,brand_name:e.target.value})}/></label><label className="dg-logo-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();uploadLogo(e.dataTransfer.files?.[0])}}><span>Portal logo</span><input aria-label="Upload a portal logo" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>uploadLogo(e.target.files?.[0])}/>{form.logo_url?<img src={form.logo_url} alt="Current portal logo"/>:<Image/>}<b>{logoUploading?'Uploading logo…':'Drop a logo here or choose a file'}</b><small>JPG, PNG, or WebP · up to 8MB</small></label><div className="dg-color-row"><label>Primary color<input type="color" value={form.primary_color} onChange={e=>setForm({...form,primary_color:e.target.value})}/></label><label>Accent color<input type="color" value={form.accent_color} onChange={e=>setForm({...form,accent_color:e.target.value})}/></label></div><label>Typography<select value={form.typography||"Geist"} onChange={e=>setForm({...form,typography:e.target.value})}><option value="Geist">Geist</option><option value="Inter">Inter</option><option value="System">System default</option></select></label><label>Support email<input type="email" value={form.support_email} onChange={e=>setForm({...form,support_email:e.target.value})}/></label><label>Portal welcome copy<textarea rows="4" value={form.portal_copy} onChange={e=>setForm({...form,portal_copy:e.target.value})}/></label><label>Portal name<input required minLength="2" maxLength="48" pattern="[a-z0-9]+(-[a-z0-9]+)*" value={portalSlug} onChange={e=>setPortalSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,'').replace(/--+/g,'-'))}/><small>Artist sign-in: {platformBase}/login · Staff sign-in: {platformBase}/admin</small></label><button className="dg-button">Save branding & portal URL</button></form><form onSubmit={requestDomain} className="dg-stack-form dg-domain-request"><h2>Connect a custom domain</h2><p>Use a subdomain such as <b>portal.yourlabel.com</b>. Root domains are not supported by this CNAME setup.</p><div className="dg-domain-quickstart"><b>Before you request it</b><ol><li>Open DNS settings with the company where you manage <b>yourlabel.com</b>.</li><li>Create a <b>CNAME</b> record: use <b>portal</b> as the host/name (or your chosen subdomain) and <b>wl.therecordbase.com</b> as the target/value.</li><li>Set it to <b>DNS-only</b> — turn off Cloudflare or CDN proxying until the connection is confirmed.</li><li>Enter the complete address below. We will show the exact record, verify it, and issue HTTPS automatically.</li></ol></div><label>Custom portal domain<input required placeholder="portal.yourlabel.com" value={customDomain} onChange={e=>setCustomDomain(e.target.value)}/></label><button className="dg-secondary">Save domain & show setup record</button></form>{requestedDomain&&<section className="dg-domain-instructions"><header><div><small>DNS SETUP</small><h2>Connect {requestedDomain.hostname}</h2></div><b className={`dg-pill ${requestedDomain.status==='verified'?'green':''}`}>{domainState}</b></header><p>At your DNS provider, create the record below. We check it automatically and create a free TLS certificate once it resolves.</p><div className="dg-review-grid"><div><small>Record type</small><b>{instructions.record_type||'CNAME'}</b></div><div><small>Name / host</small><b>{instructions.record_name||requestedDomain.hostname}</b></div><div><small>Target / value</small><b>{instructions.record_target||instructions.record_value||'wl.therecordbase.com'}</b></div><div><small>Proxy setting</small><b>DNS-only</b></div></div><ol><li>Open DNS settings for the domain and add this CNAME record.</li><li>Use the full hostname above if your provider asks for a name; do not proxy it through Cloudflare or another CDN while it is connecting.</li><li>Return here after saving. DistroGrid verifies DNS, issues HTTPS, and activates your portal automatically.</li></ol>{requestedDomain.last_error&&<div className="dg-notice">{requestedDomain.last_error}</div>}<button type="button" className="dg-secondary" disabled={checkingDomain||requestedDomain.status==='verified'} onClick={()=>checkDomain(requestedDomain.hostname)}>{checkingDomain?'Checking connection…':requestedDomain.status==='verified'?'Connection verified':'Check connection now'}</button><small>When connected: artists use <b>https://{requestedDomain.hostname}/login</b> and staff use <b>https://{requestedDomain.hostname}/admin</b>.</small></section>}</section><section className="dg-panel dg-health"><header><div><h2>Domain readiness</h2><p>{customBase}</p></div><b className={`dg-pill ${session.tenant.primary_domain?'green':''}`}>{domainState}</b></header>{[['Artist sign-in',`${customBase}/login`],['Staff admin',`${customBase}/admin`],['Custom domain',session.tenant.primary_domain||requestedDomain?.hostname||'Not connected'],['HTTPS certificate',requestedDomain?.certificate_status==='active'?'Active and renewing automatically':requestedDomain?.certificate_status==='provisioning'?'Issuing automatically':'Issued after CNAME verification'],['Branded email','SPF / DKIM status']].map(([name,status])=><div key={name}><i/><span><b>{name}</b><small>{status}</small></span></div>)}</section></div></WorkspaceShell>;
}

function WorkspaceOperations({type}) {
  const nav=useNavigate(); const location=useLocation(); const basePath=location.pathname.startsWith('/admin/workspace')?'/admin/workspace':'/workspace'; const [session,setSession]=useState(); const [releases,setReleases]=useState([]);
  useEffect(()=>{Promise.all([dg.getMe(),dg.getReleases()]).then(([me,list])=>{setSession(me.data);setReleases(list.data.data||[])})},[]);
  if(!session)return <div className="dg-loading"><div/></div>; if(isArtistAccount(session.user))return <Navigate to={basePath} replace/>;
  const catalog=type==='catalog';
  return <WorkspaceShell {...session} basePath={basePath} active={type} onLogout={()=>dg.logout().then(()=>nav('/'))}><DemoHeader eyebrow={catalog?'CANONICAL CATALOG':'DELIVERY NETWORK'} title={catalog?'Catalog':'Delivery'} description={catalog?'Shared release metadata, artist identities, and store-facing identifiers.':'Store-level delivery state and the next action for every submission.'}/><div className="dg-kpis"><article><span>Releases</span><b>{releases.length}</b><small>Canonical TRB records</small></article><article><span>Live</span><b>{releases.filter(r=>r.status==='live').length}</b><small>Delivered releases</small></article><article><span>Needs action</span><b>{releases.filter(r=>['blocked','rejected'].includes(r.delivery_status)).length}</b><small>Resolve before retry</small></article><article><span>In review</span><b>{releases.filter(r=>['PENDING','PROCESSING','REVIEW'].includes(r.moderation_status)).length}</b><small>quality review</small></article></div><section className="dg-panel dg-demo-table"><header><div><h2>{catalog?'Catalog records':'Delivery status'}</h2><p>Tenant-scoped and updated from the canonical release</p></div></header><div className="dg-release-table"><div className="head"><span>Release</span><span>Label state</span><span>quality review</span><span>Delivery</span></div>{releases.map(r=><Link to={`${basePath}/releases/${r.id}`} key={r.id}><span><i>{r.title.slice(0,2).toUpperCase()}</i><b>{r.title}<small>{(r.primary_artists||[]).join(', ')}</small></b></span><span className="dg-pill">{r.distrogrid_label_status}</span><span className="dg-pill">{r.moderation_status}</span><span>{r.delivery_status||'not submitted'} <ChevronRight/></span></Link>)}</div></section></WorkspaceShell>;
}

const demoSession = {user:{name:'Maya Chen',role:'owner'},tenant:{company_name:'Northline Music'},entitlements:{portal_plan:'pro',api_plan:'launch',portal_features:fallbackPlans.portal.pro.features,api_features:fallbackPlans.api.launch.features,limits:{artists:250,staff:10,api_requests_per_month:25000,api_keys:3,webhook_endpoints:5}}};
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
  return <><DemoHeader eyebrow="RELEASE QUEUE" title="Release queue" description="Review artist submissions, request changes, approve for quality review, or reject with a reason."/><section className="dg-panel dg-demo-table"><header><div><h2>All releases</h2><p>{rows.length} of {demoReleases.length} releases</p></div><div className="dg-demo-search"><Search/><input aria-label="Search releases" placeholder="Search releases" value={query} onChange={e=>setQuery(e.target.value)}/></div></header><div className="dg-release-table"><div className="head"><span>Release</span><span>Label state</span><span>quality review</span><span>Delivery</span></div>{rows.map(r=><Link to={`/demo/releases/${r.id}`} key={r.id}><span><i>{r.title.slice(0,2).toUpperCase()}</i><b>{r.title}<small>{r.primary_artists.join(', ')}</small></b></span><span className="dg-pill">{r.distrogrid_label_status}</span><span className="dg-pill">{r.moderation_status}</span><span>{r.delivery_status} <ChevronRight/></span></Link>)}{!rows.length&&<div className="dg-empty"><Search/><b>No matching releases</b><p>Try another title or artist.</p></div>}</div></section></>;
}

function DemoReleaseDetail({release}) {
  return <><DemoHeader eyebrow="RELEASE RECORD" title={release.title} description={`${release.primary_artists.join(', ')} · Canonical metadata and operations timeline.`} action={<Link className="dg-secondary" to="/demo/releases"><ArrowRight/> Back to releases</Link>}/><div className="dg-demo-two"><section className="dg-panel dg-demo-brand"><h2>Release metadata</h2>{[['Primary artist',release.primary_artists.join(', ')],['Label','Northline Music'],['Release date','October 18, 2026'],['Territories','Worldwide']].map(([label,value])=><label key={label}>{label}<input value={value} readOnly/></label>)}</section><section className="dg-panel dg-health"><header><div><h2>Operational state</h2><p>Latest workflow status</p></div><b className="dg-pill green">{release.status}</b></header>{[['Label review',release.distrogrid_label_status],['quality review',release.moderation_status],['Delivery',release.delivery_status],['Metadata validation','Passed']].map(([name,status])=><div key={name}><i/><span><b>{name}</b><small>{status}</small></span></div>)}</section></div></>;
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
  if(!wildcard||view==='overview') return <WorkspaceOverview session={demoSession} releases={demoReleases} preview basePath="/demo" onLogout={()=>nav('/')}/>;
  if(wildcard==='releases/new') return <Navigate to="/demo/releases" replace/>;
  const selectedRelease=wildcard.startsWith('releases/')?demoReleases.find(item=>item.id===wildcard.split('/')[1]):null;
  if(selectedRelease) return <WorkspaceShell {...demoSession} basePath="/demo" active="releases" demo onLogout={()=>nav('/')}><div className="dg-preview-note"><span>Demo account</span><p>Representative data only. Changes remain inside this demonstration.</p></div><DemoReleaseDetail release={selectedRelease}/></WorkspaceShell>;
  if(view==='settings') return <WorkspaceShell {...demoSession} basePath="/demo" active="settings" demo onLogout={()=>nav('/')}><DemoSettings/></WorkspaceShell>;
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
    <DemoHeader eyebrow="RELEASE DETAILS" title={release.title||'Untitled release'} description={`Label: ${release.distrogrid_label_status} · Review: ${release.moderation_status||'Not started'} · Delivery: ${release.delivery_status||'Not submitted'}`}/>
    {error&&<div className="dg-notice" role="alert">{error}</div>}
    <section className="dg-panel dg-label-track-review"><h2>Release metadata and assets</h2>
      <div className="dg-review-grid">{[['Primary artists',(release.primary_artists||[]).join(', ')],['Label',release.label_name],['Release date',release.release_date],['Genre',release.genre],['Language',release.language],['UPC',release.upc||'Assigned on delivery'],['Rights',release.rights_certified?'Certified':'Missing']].map(([label,value])=><div key={label}><small>{label}</small><b>{value||'Missing'}</b></div>)}</div>
      {release.artwork_path&&<img alt={`Artwork for ${release.title}`} src={`${dg.distroGridApi.defaults.baseURL}/releases/${id}/artwork`} style={{width:200,marginTop:24}}/>}
      {(release.tracks||[]).map((track,index)=><div key={track.id||index} className="dg-review-grid"><div><small>TRACK {index+1}</small><b>{track.title}</b><p>ISRC: {track.isrc||'Assigned on delivery'}</p><p>{(track.credits||[]).map(credit=>`${credit.name} (${credit.role})`).join('; ')}</p>{track.audio_path&&<audio controls preload="none" src={`${dg.distroGridApi.defaults.baseURL}/releases/${id}/tracks/${index+1}/audio`}/>}</div></div>)}
      {release.distrogrid_label_reason&&<p>Label feedback: {release.distrogrid_label_reason}</p>}
    </section>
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
    const root = document.documentElement;
    if (branding.primary_color) root.style.setProperty('--dg-violet', branding.primary_color);
    if (branding.accent_color) root.style.setProperty('--dg-mint', branding.accent_color);
    const font = {Geist:'Geist',Inter:'Inter',System:'system-ui'}[branding.typography] || 'Geist';
    root.style.setProperty('--dg-font-family', font);
    return()=>{root.style.removeProperty('--dg-violet');root.style.removeProperty('--dg-mint');root.style.removeProperty('--dg-font-family')};
  },[portalContext,location.pathname]);
  if(portalLoading) return <div className="dg-loading"><div/></div>;
  const tenantPortal = Boolean(portalContext);
  return <PortalBrandContext.Provider value={portalContext}><Routes>
    <Route path="/" element={tenantPortal?<Navigate to="/login" replace/>:<Landing/>}/>
    <Route path="/pricing" element={tenantPortal?<Navigate to="/signin" replace/>:<Pricing/>}/>
    <Route path="/docs" element={<ApiDocs navigation={<PublicNav/>}/>}/>
    <Route path="/developers/docs" element={<Navigate to="/docs" replace/>}/>
    <Route path="/developers" element={tenantPortal?<Navigate to="/signin" replace/>:<Developers/>}/>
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
    <Route path="/admin/workspace/releases" element={<WorkspaceGate staff><WorkspaceReleases/></WorkspaceGate>}/>
    <Route path="/admin/workspace/releases/:id" element={<WorkspaceGate staff><ReleaseEditor/></WorkspaceGate>}/>
    <Route path="/admin/workspace/artists" element={<WorkspaceGate staff><WorkspaceArtists/></WorkspaceGate>}/>
    <Route path="/admin/workspace/catalog" element={<WorkspaceGate staff><WorkspaceOperations type="catalog"/></WorkspaceGate>}/>
    <Route path="/admin/workspace/delivery" element={<WorkspaceGate staff><WorkspaceOperations type="delivery"/></WorkspaceGate>}/>
    <Route path="/admin/workspace/settings" element={<WorkspaceGate staff><WorkspaceSettings/></WorkspaceGate>}/>
    <Route path="/admin/workspace/branding" element={<WorkspaceGate staff><WorkspaceBranding/></WorkspaceGate>}/>
    <Route path="/admin/workspace/api" element={<WorkspaceGate staff><WorkspaceApi/></WorkspaceGate>}/>
    <Route path="*" element={<Navigate to={tenantPortal?'/signin':'/'} replace/>}/>
  </Routes></PortalBrandContext.Provider>;
}
