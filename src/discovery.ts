// Search discovery is static and must not touch card generation, storage or quotas.
export function discoveryResponse(request: Request): Response | null {
  const llmsBody = [
    '# PullCard AI',
    '',
    '> AI coding style trading card generator for GitHub profiles.',
    '',
    'PullCard AI analyzes public GitHub profile and commit metadata to generate an embeddable SVG trading card and PNG Open Graph preview image for README files and profile sharing.',
    '',
    '## Canonical URLs',
    '- Landing page: https://pullcard.sakimyto.com/',
    '- Sitemap: https://pullcard.sakimyto.com/sitemap.xml',
    '- Robots: https://pullcard.sakimyto.com/robots.txt',
    '- Experiment record (ja): https://sakimyto.com/lab/pullcard',
    '- Experiment record (en): https://sakimyto.com/en/lab/pullcard',
    '',
    '## Endpoints',
    '- `GET /`: Interactive card generator and gallery landing page.',
    '- `GET /?user=<github-login>`: Embeddable SVG trading card for a public GitHub account.',
    '- `GET /og?user=<github-login>`: PNG Open Graph preview image for a public GitHub account.',
    '',
    '## Scope',
    '- Legacy host `devcard.sakimyto.com` redirects permanently (301) to `https://pullcard.sakimyto.com`.',
    '- Static discovery files (`/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/.well-known/llms.txt`) do not query GitHub or touch cache/quota bindings.',
    '',
  ].join('\n')
  const pages: Record<string, { body: string; type: string }> = {
    '/robots.txt': {
      body: 'User-agent: Googlebot\nAllow: /\n\nUser-agent: bingbot\nAllow: /\n\nUser-agent: OAI-SearchBot\nAllow: /\n\nSitemap: https://pullcard.sakimyto.com/sitemap.xml\n',
      type: 'text/plain; charset=utf-8',
    },
    '/sitemap.xml': {
      body: '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://pullcard.sakimyto.com/</loc></url></urlset>\n',
      type: 'application/xml; charset=utf-8',
    },
    '/llms.txt': {
      body: llmsBody,
      type: 'text/plain; charset=utf-8',
    },
    '/.well-known/llms.txt': {
      body: llmsBody,
      type: 'text/plain; charset=utf-8',
    },
  }
  const path = new URL(request.url).pathname
  if (!Object.hasOwn(pages, path)) return null
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return new Response(null, {
      status: 405,
      headers: {
        Allow: 'GET, HEAD',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      },
    })
  const { body, type } = pages[path]
  return new Response(request.method === 'HEAD' ? null : body, {
    headers: {
      'Content-Type': type,
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  })
}
