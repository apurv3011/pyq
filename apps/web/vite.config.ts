import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** the public address of the site; set SITE_URL when building for another domain */
const SITE_URL = (process.env.SITE_URL || 'https://pyq-flax.vercel.app').replace(/\/+$/, '');

/** pages anyone can open without logging in: the ones search engines should know about */
const PUBLIC_PAGES = [
  { path: '/', priority: '1.0', changefreq: 'weekly' },
  { path: '/pyq', priority: '0.9', changefreq: 'weekly' },
  { path: '/signup', priority: '0.8', changefreq: 'monthly' },
  { path: '/privacy', priority: '0.3', changefreq: 'yearly' },
  { path: '/terms', priority: '0.3', changefreq: 'yearly' },
  { path: '/login', priority: '0.5', changefreq: 'monthly' },
];

/** fills %SITE_URL% in index.html and writes robots.txt and sitemap.xml next to it */
function seo(): Plugin {
  return {
    name: 'questionhour-seo',
    // 'pre': fill the address before Vite reads the links in the page
    transformIndexHtml: { order: 'pre', handler: (html) => html.replaceAll('%SITE_URL%', SITE_URL) },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        // sitemap.xml: the pages below; the other two are made by the server from the question bank
        source: ['User-agent: *', 'Allow: /', 'Disallow: /api/', '',
          `Sitemap: ${SITE_URL}/sitemap.xml`, `Sitemap: ${SITE_URL}/sitemap-topics.xml`, `Sitemap: ${SITE_URL}/sitemap-questions.xml`, ''].join('\n'),
      });
      const today = new Date().toISOString().slice(0, 10);
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          + PUBLIC_PAGES.map((p) => `  <url><loc>${SITE_URL}${p.path}</loc><lastmod>${today}</lastmod><changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority></url>`).join('\n')
          + '\n</urlset>\n',
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), seo()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
});
