import { beforeEach, describe, expect, it, vi } from 'vitest'
import worker from '../api/index'
import { GA4_SCRIPT_URL } from '../src/ga4'
import { makeCardData } from './fixtures/cardData'
import { fakeKv, installFakeEdgeCache } from './fixtures/fakeKv'

// KV に入っている「解析済みデータ」1 世代ぶん（api.test.ts と同じ構造）。
// GitHub を叩かずにカード系ルートを通すための種
function cachedData(username = 'cacheduser'): string {
  return JSON.stringify({
    v: { kind: 'ok', data: makeCardData({ username }) },
    at: Date.now() - 60_000,
  })
}

const { graphqlMock, svgToPngMock, ogpRef } = vi.hoisted(() => ({
  graphqlMock: vi.fn(),
  svgToPngMock: vi.fn(),
  ogpRef: { real: null as ((svg: string, width: number) => Promise<Uint8Array>) | null },
}))

vi.mock('../src/ogp', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../src/ogp')>()
  ogpRef.real = mod.svgToPng
  svgToPngMock.mockImplementation((...args: Parameters<typeof mod.svgToPng>) =>
    mod.svgToPng(...args),
  )
  return { ...mod, svgToPng: svgToPngMock }
})

vi.mock('@octokit/app', () => ({
  App: class {
    octokit = {
      request: async () => {
        throw new Error('Not Found')
      },
    }
    async getInstallationOctokit() {
      return { graphql: graphqlMock }
    }
  },
}))

function fakeCtx() {
  const waited: Promise<unknown>[] = []
  const ctx = {
    waitUntil: (p: Promise<unknown>) => {
      waited.push(p)
    },
    passThroughOnException: () => {},
  } as unknown as ExecutionContext
  return { ctx, flush: () => Promise.all(waited) }
}

function makeEnv(
  kv = fakeKv(),
  extra: Partial<{
    API_RATELIMIT: { limit: (opts: { key: string }) => Promise<{ success: boolean }> }
  }> = {},
) {
  return {
    GITHUB_APP_ID: '123',
    GITHUB_APP_PRIVATE_KEY: 'test-key',
    GITHUB_APP_INSTALLATION_ID: '1',
    DEVCARD_KV: kv,
    ...extra,
  }
}

function req(path: string, headers: Record<string, string> = {}) {
  return new Request(`https://pullcard.example${path}`, { headers })
}

function seededKv() {
  const kv = fakeKv()
  kv.store.set('data:v1:cacheduser', cachedData())
  return kv
}

const edge = installFakeEdgeCache()

beforeEach(() => {
  edge.reset()
  graphqlMock.mockReset()
  if (ogpRef.real) svgToPngMock.mockImplementation(ogpRef.real)
})

function parseCsp(csp: string): Map<string, string[]> {
  const directives = new Map<string, string[]>()
  for (const part of csp.split(';')) {
    const tokens = part.trim().split(/\s+/).filter(Boolean)
    if (tokens.length > 0) {
      directives.set(tokens[0].toLowerCase(), tokens.slice(1))
    }
  }
  return directives
}

const REQUIRED_PERMISSIONS = [
  'camera=()',
  'microphone=()',
  'geolocation=()',
  'payment=()',
  'usb=()',
  'bluetooth=()',
  'display-capture=()',
  'serial=()',
  'hid=()',
]

// text/html を返す経路に付くべき一式。HTML 以外のレスポンスには
// XFO / Permissions-Policy / この CSP は付けない（embeddability のため）
function expectHtmlSecurityHeaders(res: Response) {
  expect(res.headers.get('x-frame-options')).toBe('DENY')
  const pp = res.headers.get('permissions-policy') ?? ''
  for (const feature of REQUIRED_PERMISSIONS) {
    expect(pp).toContain(feature)
  }
  const directives = parseCsp(res.headers.get('content-security-policy') ?? '')
  expect(directives.get('frame-ancestors')).toEqual(["'none'"])
  expect(directives.get('base-uri')).toEqual(["'self'"])
  expect(directives.get('object-src')).toEqual(["'none'"])
  expect(directives.get('form-action')).toEqual(["'self'"])
  expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
}

describe('HTML レスポンスのセキュリティヘッダ', () => {
  it('ランディングページに XFO/Permissions-Policy/CSP/nosniff/Referrer-Policy が付く', async () => {
    const res = await worker.fetch(req('/'), makeEnv(), fakeCtx().ctx)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expectHtmlSecurityHeaders(res)
  })

  it('bot 用 OGP HTML にも同じ一式が付く', async () => {
    const res = await worker.fetch(
      req('/?user=cacheduser', { 'user-agent': 'Slackbot-LinkExpanding 1.0' }),
      makeEnv(seededKv()),
      fakeCtx().ctx,
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expectHtmlSecurityHeaders(res)
  })

  it('HTML CSP は各ディレクティブ単位で LP が使うオリジンだけを許す', async () => {
    const res = await worker.fetch(req('/'), makeEnv(), fakeCtx().ctx)
    const csp = res.headers.get('content-security-policy') ?? ''
    const directives = parseCsp(csp)
    const gaOrigin = new URL(GA4_SCRIPT_URL).origin

    // script-src: インライン script 4本と gtag.js のロード元のみ（他ディレクティブでの偽合格を防ぐ）
    expect(directives.get('script-src')).toEqual(["'self'", "'unsafe-inline'", gaOrigin])
    // style-src: インライン style 用
    expect(directives.get('style-src')).toEqual(["'self'", "'unsafe-inline'"])
    // connect-src: fetch('/api/gallery') + GA4 の送信先3ホスト（img-src での偽合格を防ぐ）
    expect(directives.get('connect-src')).toEqual([
      "'self'",
      'https://*.google-analytics.com',
      'https://*.analytics.google.com',
      'https://*.googletagmanager.com',
    ])
    // img-src / font-src / default-src / form-action
    expect(directives.get('default-src')).toEqual(["'self'"])
    expect(directives.get('font-src')).toEqual(["'self'"])
    expect(directives.get('img-src')).toEqual([
      "'self'",
      'https://*.google-analytics.com',
      'https://*.googletagmanager.com',
    ])
    expect(directives.get('form-action')).toEqual(["'self'"])

    // ワイルドカードや危険トークンが全ディレクティブに一切含まれないこと
    for (const [name, tokens] of directives) {
      for (const forbidden of ['*', 'https:', 'http:', "'unsafe-eval'", 'data:']) {
        expect(tokens, `${name} must not allow ${forbidden}`).not.toContain(forbidden)
      }
    }
    expect(csp).not.toContain('github.com')
    expect(csp).not.toContain('twitter.com')
  })

  it('エラー系・レート制限・405・静的アセットにも nosniff + Referrer-Policy が付く', async () => {
    const badReq = await worker.fetch(req('/?user=-bad--name-'), makeEnv(), fakeCtx().ctx)
    expect(badReq.status).toBe(400)
    expect(badReq.headers.get('x-content-type-options')).toBe('nosniff')
    expect(badReq.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')

    graphqlMock.mockResolvedValue({ user: null })
    const notFound = await worker.fetch(
      req('/?user=ghost', { accept: 'text/html' }),
      makeEnv(),
      fakeCtx().ctx,
    )
    expect(notFound.status).toBe(404)
    expect(notFound.headers.get('x-content-type-options')).toBe('nosniff')
    expect(notFound.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')

    const rateLimited = await worker.fetch(
      req('/api/gallery'),
      makeEnv(fakeKv(), { API_RATELIMIT: { limit: async () => ({ success: false }) } }),
      fakeCtx().ctx,
    )
    expect(rateLimited.status).toBe(429)
    expect(rateLimited.headers.get('x-content-type-options')).toBe('nosniff')
    expect(rateLimited.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')

    svgToPngMock.mockRejectedValueOnce(new Error('resvg boom'))
    const pngErr = await worker.fetch(
      req('/og?user=cacheduser'),
      makeEnv(seededKv()),
      fakeCtx().ctx,
    )
    expect(pngErr.status).toBe(500)
    expect(pngErr.headers.get('x-content-type-options')).toBe('nosniff')
    expect(pngErr.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')

    const methodNotAllowed = await worker.fetch(
      new Request('https://pullcard.example/robots.txt', { method: 'POST' }),
      makeEnv(),
      fakeCtx().ctx,
    )
    expect(methodNotAllowed.status).toBe(405)
    expect(methodNotAllowed.headers.get('x-content-type-options')).toBe('nosniff')
    expect(methodNotAllowed.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')

    const fontAsset = await worker.fetch(req('/fonts/Geist.woff2'), makeEnv(), fakeCtx().ctx)
    expect(fontAsset.status).toBe(200)
    expect(fontAsset.headers.get('x-content-type-options')).toBe('nosniff')
    expect(fontAsset.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')

    const font405 = await worker.fetch(
      new Request('https://pullcard.example/fonts/Geist.woff2', { method: 'POST' }),
      makeEnv(),
      fakeCtx().ctx,
    )
    expect(font405.status).toBe(405)
    expect(font405.headers.get('x-content-type-options')).toBe('nosniff')
    expect(font405.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
  })

  it('/api/gallery の JSON にも nosniff + Referrer-Policy が付く', async () => {
    const res = await worker.fetch(req('/api/gallery'), makeEnv(), fakeCtx().ctx)
    expect(res.status).toBe(200)
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
  })
})

describe('バッジ系レスポンスは埋め込み可能のまま', () => {
  // バッジは他サイトの README の <img> から来る。CORP/COEP を付けると
  // クロスオリジン埋め込みが壊れ、XFO/frame-ancestors/Permissions-Policy は不要な制約となるため未付与を保つ
  function expectEmbeddable(res: Response) {
    expect(res.headers.get('x-frame-options')).toBeNull()
    expect(res.headers.get('cross-origin-resource-policy')).toBeNull()
    expect(res.headers.get('cross-origin-embedder-policy')).toBeNull()
    const directives = parseCsp(res.headers.get('content-security-policy') ?? '')
    expect(directives.has('frame-ancestors')).toBe(false)
    expect(res.headers.get('permissions-policy')).toBeNull()
  }

  it('SVG カードは既存の sandbox CSP のまま、XFO なし', async () => {
    const res = await worker.fetch(req('/?user=cacheduser'), makeEnv(seededKv()), fakeCtx().ctx)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('image/svg+xml')
    expectEmbeddable(res)
    // 既存の「直接開かれてもスクリプト文脈を持たない」CSP は維持
    expect(res.headers.get('content-security-policy')).toContain('sandbox')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
  })

  it('not_found の画像応答も <img> 埋め込みを妨げない', async () => {
    graphqlMock.mockResolvedValue({ user: null })
    const res = await worker.fetch(req('/?user=ghost'), makeEnv(), fakeCtx().ctx)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('image/svg+xml')
    expectEmbeddable(res)
  })

  it('/og の PNG も <img> 埋め込みを妨げない', async () => {
    const res = await worker.fetch(req('/og?user=cacheduser'), makeEnv(seededKv()), fakeCtx().ctx)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expectEmbeddable(res)
  })

  it('placeholder（上流障害時）の SVG も同じ扱い', async () => {
    graphqlMock.mockRejectedValue(new Error('github down'))
    const res = await worker.fetch(req('/?user=someuser'), makeEnv(), fakeCtx().ctx)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('image/svg+xml')
    expectEmbeddable(res)
  })
})
