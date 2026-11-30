import { describe, expect, it } from 'vitest'
import {
  GA4_CANONICAL_HOST,
  GA4_INLINE_SCRIPT,
  GA4_MEASUREMENT_ID,
  GA4_SCRIPT_URL,
  sanitizeReferrer,
  shouldLoadGa4,
} from '../src/ga4'
import { renderLandingPage } from '../src/landing'

describe('PullCard AI GA4 tag', () => {
  it('本番ホスト pullcard.sakimyto.com の / かつ DNT/GPC オフ時のみ有効', () => {
    let enabled = 0
    for (const hostname of [
      GA4_CANONICAL_HOST,
      'devcard.sakimyto.com',
      'localhost',
      'devcard-ai.sakimyto.workers.dev',
    ]) {
      for (const pathname of ['/', '/og', '/api']) {
        for (const dnt of [false, true]) {
          for (const gpc of [false, true]) {
            const actual = shouldLoadGa4({ hostname, pathname, dnt, gpc })
            const expected = hostname === GA4_CANONICAL_HOST && pathname === '/' && !dnt && !gpc
            expect(actual).toBe(expected)
            if (actual) enabled += 1
          }
        }
      }
    }
    expect(enabled).toBe(1)
  })

  it('リファラのクエリ・パスと危険スキームを除去する', () => {
    expect(sanitizeReferrer('https://github.com/user/repo?token=secret')).toBe(
      'https://github.com/',
    )
    expect(sanitizeReferrer('javascript:alert(1)')).toBe('')
    expect(sanitizeReferrer('')).toBe('')
  })

  it('LP HTML に G-S4896C0F2J タグを含み、クエリなし固定 URL で計測する', () => {
    const html = renderLandingPage()
    expect(html).toContain('<script data-ga4>')
    expect(html).toContain(GA4_MEASUREMENT_ID)
    expect(html).toContain(GA4_SCRIPT_URL)
    expect(GA4_INLINE_SCRIPT).toContain("page_location: 'https://pullcard.sakimyto.com/'")
    expect(GA4_INLINE_SCRIPT).toContain('allow_google_signals: false')
  })
})
