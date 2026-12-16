import { beforeEach, describe, expect, it, vi } from 'vitest'
import worker from '../api/index'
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

const { graphqlMock } = vi.hoisted(() => ({ graphqlMock: vi.fn() }))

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

function makeEnv(kv = fakeKv()) {
  return {
    GITHUB_APP_ID: '123',
    GITHUB_APP_PRIVATE_KEY: 'test-key',
    GITHUB_APP_INSTALLATION_ID: '1',
    DEVCARD_KV: kv,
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
})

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
  const csp = res.headers.get('content-security-policy') ?? ''
  expect(csp).toContain("frame-ancestors 'none'")
  expect(csp).toContain("base-uri 'self'")
  expect(csp).toContain("object-src 'none'")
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

  it('HTML CSP は LP が実際に使う外部オリジンだけを許す', async () => {
    const res = await worker.fetch(req('/'), makeEnv(), fakeCtx().ctx)
    const csp = res.headers.get('content-security-policy') ?? ''
    // gtag.js の動的ロード元と計測送信先（これが無いと GA4 が止まる）
    expect(csp).toContain('script-src')
    expect(csp).toContain('https://www.googletagmanager.com')
    expect(csp).toContain('https://*.google-analytics.com')
    // 自前のインライン script/style を通す（これが無いと LP が動かない）
    expect(csp).toContain("'unsafe-inline'")
    // 同一オリジンの資産（フォント・/api/gallery・プレビュー SVG）
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("font-src 'self'")
    // 許可リスト外の外部オリジンが紛れ込んでいない
    expect(csp).not.toContain('github.com')
    expect(csp).not.toContain('twitter.com')
  })

  it('エラー系の平文レスポンスにも nosniff + Referrer-Policy が付く', async () => {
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
  })

  it('/api/gallery の JSON にも nosniff + Referrer-Policy が付く', async () => {
    const res = await worker.fetch(req('/api/gallery'), makeEnv(), fakeCtx().ctx)
    expect(res.status).toBe(200)
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
  })
})

describe('バッジ系レスポンスは埋め込み可能のまま', () => {
  // バッジは他サイトの README の <img> から来る。XFO / frame-ancestors は
  // <img> に効かないが、HTML 向けヘッダを画像応答へ持ち込まないことを機械で守る
  function expectEmbeddable(res: Response) {
    expect(res.headers.get('x-frame-options')).toBeNull()
    const csp = res.headers.get('content-security-policy') ?? ''
    expect(csp).not.toContain('frame-ancestors')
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
