import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = process.env.BUILD_PATH || path.join(frontendDir, 'build');
const siteUrl = 'https://therecordbase.com';
const imageUrl = `${siteUrl}/og-image.png`;
const template = await readFile(path.join(buildDir, 'index.html'), 'utf8');

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function replaceHeadTag(html, regex, replacement) {
  return regex.test(html) ? html.replace(regex, replacement) : html.replace('</head>', `${replacement}</head>`);
}

function navigation() {
  return '<header class="trb-seo-nav"><a class="trb-seo-brand" href="/">The Record Base</a><nav aria-label="Main navigation"><a href="/artists">Artists</a><a href="/labels">Labels</a><a href="/pricing">Pricing</a><a href="/product-suite">Platform</a><a href="/support">Support</a></nav></header>';
}

function wrapContent(main) {
  return `<div class="trb-seo-prerender">${navigation()}<main>${main}</main><footer><a href="/">The Record Base</a><a href="/pricing">Pricing</a><a href="/support">Support</a></footer></div>`;
}

const snapshotStyles = `<style id="trb-seo-snapshot-style">
.trb-seo-prerender{min-height:100vh;background:#080d17;color:#f7faff;font-family:Inter,Arial,sans-serif;line-height:1.6}.trb-seo-prerender *{box-sizing:border-box}.trb-seo-prerender a{color:#91c3ff}.trb-seo-nav,.trb-seo-prerender main,.trb-seo-prerender footer{max-width:1180px;margin:auto;padding:28px 24px}.trb-seo-nav{display:flex;justify-content:space-between;align-items:center;gap:24px}.trb-seo-brand{color:#fff!important;font-size:20px;font-weight:800;text-decoration:none}.trb-seo-nav nav{display:flex;flex-wrap:wrap;gap:18px}.trb-seo-nav nav a{text-decoration:none}.trb-seo-prerender main{padding-top:72px;padding-bottom:100px}.trb-seo-prerender h1{max-width:900px;margin:0 0 24px;font-size:clamp(40px,6vw,76px);line-height:1.06;letter-spacing:-.04em}.trb-seo-prerender h1 span{display:block;color:#84b9ff}.trb-seo-prerender h2{margin:66px 0 12px;font-size:clamp(27px,3vw,39px);line-height:1.18}.trb-seo-prerender h3{margin:0 0 8px;font-size:20px}.trb-seo-prerender p{max-width:790px;color:#bfcbdb}.trb-seo-prerender .trb-seo-eyebrow{color:#86bcff;font-size:12px;font-weight:800;letter-spacing:.16em;text-transform:uppercase}.trb-seo-prerender .trb-seo-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px;margin-top:26px}.trb-seo-prerender .trb-seo-grid>article{padding:24px;border:1px solid #2c3b53;border-radius:14px;background:#111c2d}.trb-seo-prerender .trb-seo-grid p{margin:0;font-size:14px}.trb-seo-prerender .trb-seo-actions{display:flex;flex-wrap:wrap;gap:14px;margin-top:30px}.trb-seo-prerender .trb-seo-actions a{padding:12px 18px;border-radius:8px;background:#1476ea;color:#fff;text-decoration:none;font-weight:700}.trb-seo-prerender footer{display:flex;gap:22px;border-top:1px solid #2c3b53}@media(max-width:680px){.trb-seo-nav{align-items:flex-start;flex-direction:column}.trb-seo-prerender main{padding-top:44px}}
</style>`;

function renderSnapshot({ pathname, title, description, main, schemas = [], image = imageUrl }) {
  const canonical = `${siteUrl}${pathname}`;
  let html = template;
  const tags = [
    [/\<title\>[\s\S]*?\<\/title\>/i, `<title>${escapeHtml(title)}</title>`],
    [/\<meta\s+name="description"[^>]*\>/i, `<meta name="description" content="${escapeHtml(description)}"/>`],
    [/\<meta\s+name="robots"[^>]*\>/i, '<meta name="robots" content="index, follow"/>'],
    [/\<link\s+rel="canonical"[^>]*\>/i, `<link rel="canonical" href="${escapeHtml(canonical)}"/>`],
    [/\<meta\s+property="og:title"[^>]*\>/i, `<meta property="og:title" content="${escapeHtml(title)}"/>`],
    [/\<meta\s+property="og:description"[^>]*\>/i, `<meta property="og:description" content="${escapeHtml(description)}"/>`],
    [/\<meta\s+property="og:url"[^>]*\>/i, `<meta property="og:url" content="${escapeHtml(canonical)}"/>`],
    [/\<meta\s+property="og:image"[^>]*\>/i, `<meta property="og:image" content="${escapeHtml(image)}"/>`],
    [/\<meta\s+name="twitter:title"[^>]*\>/i, `<meta name="twitter:title" content="${escapeHtml(title)}"/>`],
    [/\<meta\s+name="twitter:description"[^>]*\>/i, `<meta name="twitter:description" content="${escapeHtml(description)}"/>`],
    [/\<meta\s+name="twitter:image"[^>]*\>/i, `<meta name="twitter:image" content="${escapeHtml(image)}"/>`],
  ];
  for (const [pattern, replacement] of tags) html = replaceHeadTag(html, pattern, replacement);
  const jsonLd = schemas.map((schema) => `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`).join('');
  html = html.replace('</head>', `${snapshotStyles}${jsonLd}</head>`);
  html = html.replace('<noscript>You need to enable JavaScript to run this app.</noscript>', '<noscript>Interactive account tools require JavaScript.</noscript>');
  if (!html.includes('<div id="root"></div>')) throw new Error('React root not found in built index.html');
  return html.replace('<div id="root"></div>', `<div id="root">${wrapContent(main)}</div>`);
}

const breadcrumb = (name, pathname) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/` },
    ...(pathname === '/' ? [] : [{ '@type': 'ListItem', position: 2, name, item: `${siteUrl}${pathname}` }])],
});

const home = renderSnapshot({
  pathname: '/',
  title: 'The Record Base | Music Distribution for Artists and Labels',
  description: 'Music distribution for artists, labels, and teams. Release to 450+ platforms, launch smarter campaigns, and manage every release in one place.',
  main: `<p class="trb-seo-eyebrow">Music distribution for artists, labels, and teams</p><h1>Build your base.<span>Release everywhere.</span></h1><p>Deliver music, manage launches, create links, run video releases, and keep the catalog organized from one clean operating layer.</p><div class="trb-seo-actions"><a href="/signup">Start free</a><a href="/pricing">Explore pricing</a></div><section><h2>Fewer tabs. Cleaner releases.</h2><p>The Record Base connects distribution, release links, analytics, royalties, team workflow, awards, and developer API access.</p><div class="trb-seo-grid"><article><h3>Distribution</h3><p>Prepare releases for stores and social platforms.</p></article><article><h3>Launch tools</h3><p>Create release links and pre-save pages around each campaign.</p></article><article><h3>Team workflow</h3><p>Keep labels, managers, and collaborators connected to the release.</p></article></div></section><section><h2>Pick the path that matches your catalog.</h2><p><a href="/artists">Artists</a> can start with one release. <a href="/labels">Labels</a> can manage rosters, branding, and team visibility. <a href="/book-demo">Enterprise teams</a> can discuss catalogs and API workflows.</p></section>`,
  schemas: [
    { '@context': 'https://schema.org', '@type': 'Organization', name: 'The Record Base', url: siteUrl, logo: `${siteUrl}/favicon.svg` },
    { '@context': 'https://schema.org', '@type': 'WebSite', name: 'The Record Base', url: siteUrl },
    { '@context': 'https://schema.org', '@type': 'WebApplication', name: 'The Record Base', url: siteUrl, applicationCategory: 'BusinessApplication', operatingSystem: 'Web', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } },
    breadcrumb('Home', '/'),
  ],
});

const pricing = renderSnapshot({
  pathname: '/pricing',
  title: 'Pricing | The Record Base',
  description: 'Choose pricing by what you actually need: release tools, more control, or full team features. Compare plans for fan growth, branding, and roster management.',
  main: `<p class="trb-seo-eyebrow">Pricing by release stage</p><h1>Pick the plan that matches your workload.</h1><p>Start with The Record Base for distribution, apply to TRB Select for selective artist services, or pursue a separate TRB Music Group label agreement if invited. These are different relationships.</p><div class="trb-seo-actions"><a href="/signup">Start free</a><a href="/compare">Compare plans</a></div><section><h2>Each upgrade should solve a more serious release problem.</h2><div class="trb-seo-grid"><article><h3>Artist</h3><p>Free social-first distribution for one artist.</p></article><article><h3>Musician</h3><p>One artist with distribution to all stores.</p></article><article><h3>Musician Pro</h3><p>A small roster with custom label identity.</p></article><article><h3>Label</h3><p>Roster operations, team workflow, royalty splits, and API access.</p></article></div></section><section><h2>Built for artists and label teams.</h2><p>Review <a href="/pricing">current plan details</a>, explore <a href="/labels">label workflows</a>, or <a href="/book-demo">book a demo</a> for larger catalog needs.</p></section>`,
  schemas: [breadcrumb('Pricing', '/pricing')],
});

await mkdir(path.join(buildDir, 'seo'), { recursive: true });
await writeFile(path.join(buildDir, 'seo', 'home.html'), home);
await writeFile(path.join(buildDir, 'seo', 'pricing.html'), pricing);

const distroGridUrl = 'https://distrogrid.therecordbase.com';
const distroGridImage = `${distroGridUrl}/distrogrid-og-image.png`;
const distroGridPages = [
  { path: '/', file: 'distrogrid-home.html', title: 'DistroGrid — Music distribution infrastructure', description: 'Run your music distribution business with a branded artist portal, label review, delivery operations, and a versioned API.', eyebrow: 'Music distribution infrastructure', heading: 'Run your distribution business from one system.', body: 'Give artists and staff a branded workspace connected to release review, quality checks, delivery status, catalog, and royalty operations.' },
  { path: '/pricing', file: 'distrogrid-pricing.html', title: 'DistroGrid Pricing — Portal and API plans', description: 'Compare DistroGrid white-label portal and music distribution API plans, features, and capacity limits.', eyebrow: 'Portal and API plans', heading: 'Pricing built for real operations.', body: 'Choose a white-label portal plan, an API plan, or both. Published plans show artist, staff, submission, request, key, and webhook capacity.' },
  { path: '/developers', file: 'distrogrid-developers.html', title: 'DistroGrid API — Build your distribution product', description: 'Explore DistroGrid API access for releases, assets, delivery, catalog, royalties, and signed webhooks.', eyebrow: 'Versioned REST API', heading: 'Build your distribution product.', body: 'Use scoped keys, test and live environments, idempotent submission, and signed status events. Read the public API reference before applying.' },
  { path: '/docs', file: 'distrogrid-docs.html', title: 'DistroGrid API Documentation', description: 'Read the public DistroGrid API reference, authentication guide, release workflow, and webhook documentation.', eyebrow: 'Developer documentation', heading: 'Build your distribution integration.', body: 'Explore authentication, release uploads, identifiers, webhooks, limits, and the deployed endpoint reference.' },
];

function renderDistroGridSnapshot(page) {
  const canonical = `${distroGridUrl}${page.path}`;
  let html = template;
  const tags = [
    [/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(page.title)}</title>`],
    [/<meta\s+name="description"[^>]*>/i, `<meta name="description" content="${escapeHtml(page.description)}"/>`],
    [/<meta\s+name="robots"[^>]*>/i, '<meta name="robots" content="index, follow"/>'],
    [/<meta\s+property="og:site_name"[^>]*>/i, '<meta property="og:site_name" content="DistroGrid"/>'],
    [/<link\s+rel="canonical"[^>]*>/i, `<link rel="canonical" href="${escapeHtml(canonical)}"/>`],
    [/<meta\s+property="og:title"[^>]*>/i, `<meta property="og:title" content="${escapeHtml(page.title)}"/>`],
    [/<meta\s+property="og:description"[^>]*>/i, `<meta property="og:description" content="${escapeHtml(page.description)}"/>`],
    [/<meta\s+property="og:url"[^>]*>/i, `<meta property="og:url" content="${escapeHtml(canonical)}"/>`],
    [/<meta\s+property="og:image"[^>]*>/i, `<meta property="og:image" content="${distroGridImage}"/>`],
    [/<meta\s+property="og:image:alt"[^>]*>/i, '<meta property="og:image:alt" content="DistroGrid music distribution infrastructure"/>'],
    [/<meta\s+name="twitter:title"[^>]*>/i, `<meta name="twitter:title" content="${escapeHtml(page.title)}"/>`],
    [/<meta\s+name="twitter:description"[^>]*>/i, `<meta name="twitter:description" content="${escapeHtml(page.description)}"/>`],
    [/<meta\s+name="twitter:image"[^>]*>/i, `<meta name="twitter:image" content="${distroGridImage}"/>`],
    [/<meta\s+name="twitter:image:alt"[^>]*>/i, '<meta name="twitter:image:alt" content="DistroGrid music distribution infrastructure"/>'],
  ];
  for (const [pattern, replacement] of tags) html = replaceHeadTag(html, pattern, replacement);
  const content = `<div class="dg-seo-prerender"><header><a href="/">DistroGrid</a><nav><a href="/pricing">Pricing</a><a href="/developers">Developers</a><a href="/docs">API docs</a><a href="/apply">Apply</a></nav></header><main><small>${escapeHtml(page.eyebrow)}</small><h1>${escapeHtml(page.heading)}</h1><p>${escapeHtml(page.body)}</p><div class="dg-seo-actions"><a href="/apply">Request access</a><a href="/demo">Explore demo</a></div></main><footer><a href="https://therecordbase.com/contact">Contact</a><a href="https://therecordbase.com/terms">Terms</a><a href="https://therecordbase.com/privacy">Privacy</a></footer></div>`;
  const style = '<style>.dg-seo-prerender{min-height:100vh;background:#f3f4f6;color:#242834;font-family:Arial,sans-serif}.dg-seo-prerender *{box-sizing:border-box}.dg-seo-prerender header,.dg-seo-prerender main,.dg-seo-prerender footer{max-width:1200px;margin:auto;padding:28px 24px}.dg-seo-prerender header,.dg-seo-prerender nav,.dg-seo-prerender footer,.dg-seo-actions{display:flex;flex-wrap:wrap;gap:20px}.dg-seo-prerender header{justify-content:space-between}.dg-seo-prerender a{color:#5745b8}.dg-seo-prerender main{padding-top:90px;padding-bottom:110px}.dg-seo-prerender small{color:#5745b8;text-transform:uppercase;font-weight:700;letter-spacing:.12em}.dg-seo-prerender h1{max-width:850px;font-size:clamp(40px,6vw,72px);line-height:1.1}.dg-seo-prerender p{max-width:760px;font-size:19px;line-height:1.6}.dg-seo-actions{margin-top:30px}.dg-seo-actions a{padding:12px 18px;border-radius:8px;background:#6855e8;color:#fff;text-decoration:none}.dg-seo-prerender footer{border-top:1px solid #dfe1e6}</style>';
  html = html.replace('</head>', `${style}</head>`);
  html = html.replace('<noscript>You need to enable JavaScript to run this app.</noscript>', '<noscript>Interactive DistroGrid tools require JavaScript.</noscript>');
  return html.replace('<div id="root"></div>', `<div id="root">${content}</div>`);
}

for (const page of distroGridPages) {
  await writeFile(path.join(buildDir, 'seo', page.file), renderDistroGridSnapshot(page));
}

if (process.env.TRB_SEO_AFFILIATE_JSON || process.env.TRB_SEO_AFFILIATE_API) {
  const affiliate = process.env.TRB_SEO_AFFILIATE_JSON
    ? JSON.parse(await readFile(process.env.TRB_SEO_AFFILIATE_JSON, 'utf8'))
    : await (async () => {
      const response = await fetch(process.env.TRB_SEO_AFFILIATE_API, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error(`Affiliate snapshot API returned ${response.status}`);
      return response.json();
    })();
  if (!affiliate.active || !/^[a-z0-9-]+$/.test(affiliate.slug || '')) throw new Error('Affiliate snapshot requires an active public slug');
  const pathname = `/${affiliate.slug}`;
  const name = escapeHtml(affiliate.name);
  const headline = escapeHtml(affiliate.headline || affiliate.description || 'Referral offer for The Record Base plans and pricing.');
  const description = escapeHtml(affiliate.description || '');
  const discount = Number(affiliate.discount_percent) || 0;
  const referral = renderSnapshot({
    pathname,
    title: `${affiliate.name} | Offer | The Record Base`,
    description: affiliate.headline || affiliate.description || 'Referral offer for The Record Base plans and pricing.',
    image: affiliate.image_url || imageUrl,
    main: `<p class="trb-seo-eyebrow">${discount > 0 ? `${discount}% off referral page` : 'Referral offer'}</p><h1>${name}</h1>${affiliate.title ? `<p>${escapeHtml(affiliate.title)}</p>` : ''}<p>${headline}</p>${description ? `<p>${description}</p>` : ''}<div class="trb-seo-actions"><a href="/pricing?ref=${encodeURIComponent(affiliate.slug)}">Explore plans</a></div><section><h2>Music distribution with The Record Base.</h2><p>Review the current plans and choose the release workflow that fits your catalog.</p></section>`,
    schemas: [breadcrumb(affiliate.name, pathname)],
  });
  await writeFile(path.join(buildDir, 'seo', `${affiliate.slug}.html`), referral);
}

console.log(`Generated crawlable HTML snapshots in ${path.join(buildDir, 'seo')}`);
