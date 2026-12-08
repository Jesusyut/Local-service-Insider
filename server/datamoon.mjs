const siteHosts = new Set(['localserviceinsider.com', 'www.localserviceinsider.com']);
const privatePages = new Set(['/admin', '/starlit/link', '/turf/book.html', '/turf/thanks.html']);
const campaignParams = /^(utm_(source|medium|campaign|term|content|id)|fbclid|gclid|msclkid)$/;
const identityHosts = ['https://i.liadm.com', 'https://idx.liadm.com', 'https://rp.liadm.com', 'https://rpr.liadm.com'];
const visitorHead = [
 '<link rel="stylesheet" href="/visitor-privacy.css">',
 '<template id="datamoon-installation"><script async src="https://app.datamoon.com/script?request_id=localserviceinsidercom"></script></template>',
 '<script defer src="/visitor-privacy.js"></script>',
 '</head>'
].join('\n');
const policySources = {
 'script-src': ["'self'", 'https://app.datamoon.com', 'https://d-code.liadm.com'],
 'style-src': ["'self'"],
 'connect-src': ['https://app.datamoon.com', ...identityHosts],
 'img-src': identityHosts,
 'frame-src': identityHosts
};

export function dataMoonPage(req, res, html) {
 const host = String(req.headers.host || '').split(':')[0].toLowerCase();
 if (!siteHosts.has(host)) return html;
 const url = new URL(req.url, 'https://localserviceinsider.com');
 const path = url.pathname.replace(/\/$/, '');
 const privacy = path === '/privacy' || path === '/yard/privacy';
 if (privatePages.has(path) || (!privacy && [...url.searchParams.keys()].some(key => !campaignParams.test(key)))) return html;
 const vary = res.getHeader('Vary');
 res.setHeader('Vary', vary ? vary+', Sec-GPC' : 'Sec-GPC');
 if (req.headers['sec-gpc'] === '1' && !privacy) return html;

 const htmlText = String(html);
 if (!/<\/head\s*>/i.test(htmlText)) return html;
 const policy = new Map(String(res.getHeader('Content-Security-Policy') || '').split(';').filter(s => s.trim())
  .map(s => {const [name, ...sources] = s.trim().split(/\s+/);return [name, sources];}));
 for (const [name, sources] of Object.entries(policySources)) {
  policy.set(name, [...new Set([...(policy.get(name) || policy.get('default-src') || []).filter(s => s !== "'none'"), ...sources])]);
 }
 res.setHeader('Content-Security-Policy', [...policy].map(([name, sources]) => [name, ...sources].join(' ')).join('; '));
 return htmlText.replace(/<\/head\s*>/i, visitorHead);
}
