import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(process.env.BUILD_PATH||'build-ffm');
if(!path.basename(root).includes('ffm'))throw new Error('Refusing to modify a non-FFM build directory');
const keep=new Set(['index.html','asset-manifest.json','static','platform-logos','ffm-favicon.svg']);
for(const name of fs.readdirSync(root))if(!keep.has(name))fs.rmSync(path.join(root,name),{recursive:true,force:true});
fs.writeFileSync(path.join(root,'robots.txt'),'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /dashboard\nDisallow: /pre-saves\nDisallow: /bio-links\nDisallow: /audience\nDisallow: /analytics\nDisallow: /billing\nSitemap: https://ffm.therecordbase.com/sitemap.xml\n');
fs.writeFileSync(path.join(root,'sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+['/','/pricing','/terms','/privacy'].map(p=>'<url><loc>https://ffm.therecordbase.com'+p+'</loc></url>').join('')+'</urlset>');
console.log('Prepared independent TRB Links public assets.');
