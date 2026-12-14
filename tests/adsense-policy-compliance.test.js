import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Google AdSense Program Policy Compliance & Trust Pages Suite', () => {
  const rootDir = path.resolve(__dirname, '..');
  const publicDir = path.join(rootDir, 'public');

  it('verifies English trust & policy markdown files exist', () => {
    const requiredFiles = [
      'content/english/pages/privacy-policy.md',
      'content/english/pages/terms-of-service.md',
      'content/english/pages/cookie-policy.md',
      'content/english/pages/disclaimer.md',
    ];

    for (const relPath of requiredFiles) {
      const fullPath = path.join(rootDir, relPath);
      expect(fs.existsSync(fullPath), `Missing ${relPath}`).toBe(true);
    }
  });

  it('verifies English pages _index.md prevents empty container rendering', () => {
    const enIndex = fs.readFileSync(path.join(rootDir, 'content/english/pages/_index.md'), 'utf-8');
    expect(enIndex).toContain('render: never');
    expect(enIndex).toContain('list: never');
  });

  it('verifies public builds all English legal policy pages', () => {
    const publicPages = [
      'privacy-policy/index.html',
      'terms-of-service/index.html',
      'cookie-policy/index.html',
      'disclaimer/index.html',
    ];

    for (const relPath of publicPages) {
      const fullPath = path.join(publicDir, relPath);
      expect(fs.existsSync(fullPath), `Missing public page ${relPath}`).toBe(true);
      const html = fs.readFileSync(fullPath, 'utf-8');
      expect(html.length).toBeGreaterThan(1000);
    }
  });

  it('verifies ads.txt exists and contains valid Google AdSense authorized seller record', () => {
    const adsTxtPath = path.join(rootDir, 'static/ads.txt');
    expect(fs.existsSync(adsTxtPath)).toBe(true);
    const content = fs.readFileSync(adsTxtPath, 'utf-8');
    expect(content).toMatch(/google\.com,\s*pub-2923963189049867,\s*DIRECT,\s*f08c47fec0942fa0/);
  });

  it('verifies robots.txt explicitly allows Mediapartners-Google crawler and declares only XML sitemaps', () => {
    const robotsPath = path.join(rootDir, 'static/robots.txt');
    expect(fs.existsSync(robotsPath)).toBe(true);
    const content = fs.readFileSync(robotsPath, 'utf-8');
    expect(content).toContain('User-agent: Mediapartners-Google');
    expect(content).toContain('User-agent: Googlebot');

    const sitemapLines = content.split(/\r?\n/).filter((line) => /^Sitemap:/i.test(line.trim()));
    expect(sitemapLines.length).toBeGreaterThanOrEqual(1);
    for (const line of sitemapLines) {
      expect(line.trim()).toMatch(/\.xml$/i);
    }
  });

  it('verifies AdSense script is strictly limited to substantive editorial pages and gated from thin/utility/legal pages', () => {
    const pubSnippet = 'ca-pub-2923963189049867';

    // Present on substantive editorial pages: Home, Blog index, Blog articles, Engineering Series
    const editorialPages = [
      'index.html',
      'blog/index.html',
      'blog/tls-demystified-part1-cryptography-keys-csr-ca-explained/index.html',
      'series/index.html',
    ];
    for (const relPath of editorialPages) {
      const fullPath = path.join(publicDir, relPath);
      expect(fs.existsSync(fullPath), `Missing editorial page ${relPath}`).toBe(true);
      expect(fs.readFileSync(fullPath, 'utf-8'), `Expected AdSense script on ${relPath}`).toContain(pubSnippet);
    }

    // Strictly gated from 404, admin, taxonomy, utility, short-form, news-feed, and legal pages
    const adFreePages = [
      '404.html',
      'admin-articles/index.html',
      'tags/index.html',
      'tags/ex280/index.html',
      'categories/index.html',
      'pulse/index.html',
      'brew/index.html',
      'brew/ai-agents-fail-at-the-harness-not-the-model/index.html',
      'about/index.html',
      'contact/index.html',
      'newsletter/index.html',
      'privacy-policy/index.html',
      'terms-of-service/index.html',
      'cookie-policy/index.html',
      'disclaimer/index.html',
    ];
    for (const relPath of adFreePages) {
      const fullPath = path.join(publicDir, relPath);
      if (fs.existsSync(fullPath)) {
        expect(fs.readFileSync(fullPath, 'utf-8'), `AdSense script must NOT load on ${relPath}`).not.toContain(pubSnippet);
      }
    }
  });

  it('verifies thin taxonomy, utility, and individual brew pages are noindex and excluded from sitemap.xml', () => {
    const sitemapXml = fs.readFileSync(path.join(publicDir, 'sitemap.xml'), 'utf-8');
    expect(sitemapXml).not.toMatch(/<loc>[^<]*\/tags\//i);
    expect(sitemapXml).not.toMatch(/<loc>[^<]*\/categories\//i);
    expect(sitemapXml).not.toMatch(/<loc>[^<]*\/newsletter\//i);
    expect(sitemapXml).not.toMatch(/<loc>[^<]*\/brew\/[^<]+/i);

    // Core editorial sections remain indexed in sitemap.xml
    expect(sitemapXml).toMatch(/<loc>https:\/\/gcloudcafe\.com\/<\/loc>/);
    expect(sitemapXml).toMatch(/<loc>https:\/\/gcloudcafe\.com\/series\/<\/loc>/);
    expect(sitemapXml).toMatch(/<loc>https:\/\/gcloudcafe\.com\/blog\/tls-demystified-part1-cryptography-keys-csr-ca-explained\/<\/loc>/);

    const noIndexPages = [
      'tags/ex280/index.html',
      'categories/index.html',
      'newsletter/index.html',
      'brew/ai-agents-fail-at-the-harness-not-the-model/index.html',
    ];
    for (const relPath of noIndexPages) {
      const fullPath = path.join(publicDir, relPath);
      if (fs.existsSync(fullPath)) {
        const html = fs.readFileSync(fullPath, 'utf-8');
        expect(html, `Expected noindex on ${relPath}`).toMatch(/<meta\s+[^>]*name=["']?robots["']?[^>]*content=["']?noindex,\s*follow["']?/i);
      }
    }
  });

  it('verifies Cloud Pulse SSR renders cards in initial HTML and About page carries editorial E-E-A-T standards', () => {
    const pulseHtml = fs.readFileSync(path.join(publicDir, 'pulse/index.html'), 'utf-8');
    const pulseCards = pulseHtml.match(/class="[^"]*cloud-pulse-card/g) || [];
    expect(pulseCards.length).toBeGreaterThanOrEqual(5);

    const aboutHtml = fs.readFileSync(path.join(publicDir, 'about/index.html'), 'utf-8');
    expect(aboutHtml).toContain('Editorial Standards');
    expect(aboutHtml).toContain('contact@gcloudcafe.com');
    expect(aboutHtml).not.toContain('tharunvempati268@gmail.com');
  });

  it('verifies zero broken internal links across the entire public HTML build', () => {
    const htmlFiles = [];
    function scan(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) scan(full);
        else if (entry.name.endsWith('.html')) htmlFiles.push(full);
      }
    }
    scan(publicDir);

    const allPaths = new Set();
    function indexDir(dir, prefix) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        allPaths.add(rel);
        if (entry.isDirectory()) indexDir(path.join(dir, entry.name), rel);
      }
    }
    indexDir(publicDir, '');

    const broken = [];
    const linkRegex = /href=(?:"([^"#?\s>]+)"|'([^'#?\s>]+)'|([^"'#?\s>]+))/gi;

    for (const file of htmlFiles) {
      const content = fs.readFileSync(file, 'utf8');
      let match;
      while ((match = linkRegex.exec(content)) !== null) {
        let url = match[1] || match[2] || match[3];
        if (!url) continue;
        if (
          url.startsWith('http://') ||
          url.startsWith('https://') ||
          url.startsWith('mailto:') ||
          url.startsWith('tel:') ||
          url.startsWith('javascript:') ||
          url.startsWith('data:')
        ) continue;

        url = url.split('#')[0].split('?')[0];
        if (!url || url === '/') continue;

        let target = url.startsWith('/') ? url.slice(1) : url;
        if (target.endsWith('/')) target = target.slice(0, -1);

        const exists =
          allPaths.has(target) ||
          allPaths.has(`${target}/index.html`) ||
          allPaths.has(`${target}.html`);

        if (!exists) {
          broken.push(`${path.relative(publicDir, file)} -> ${url}`);
        }
      }
    }

    expect(broken, `Found broken links: ${JSON.stringify(broken, null, 2)}`).toHaveLength(0);
  });
});
