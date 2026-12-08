import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'

// /api/subscription/checkout_sessions sends a buyer back to the host they started on, so a buyer
// signed in only on the old .ai domain keeps their session on the success page. Any other Origin,
// and none at all (the app's Bearer requests), returns to www.enconvo.com. No request leaves this
// process.
//
// Run: node --test scripts/checkout-return.test.mjs

process.env.STRIPE_SECRET_KEY = 'stand-in'

async function checkoutRoute() {
  const sessions = []
  class Stripe {
    constructor() {
      this.checkout = {
        sessions: {
          create: async (params) => {
            sessions.push(params)
            return { id: 'cs_test', url: 'https://checkout.stripe.com/c/pay/cs_test' }
          },
        },
      }
    }
  }
  const mocks = {
    stripe: Stripe,
    '@/utils/auth': { withAuth: (handler) => handler },
    '@/i18n/locale': {
      getLocale: (locale) => locale || 'en',
      localizePath: (path, locale) => (locale === 'en' ? path : `/${locale}${path}`),
    },
    '@/lib/affiliate-journey': {
      affiliateJourneyFrom: () => null,
      affiliateMetadata: () => ({}),
      affiliateCheckoutDiscount: async () => ({
        promotion_code: null,
        friend_discount_percent: 0,
        friend_discount_eligible: false,
        referrer_code: null,
      }),
      affiliatePromotionCode: async () => null,
      reportAffiliateCheckout: async () => {},
    },
    '@/lib/campaign-journey': {
      campaignJourneyFrom: () => null,
      campaignMetadata: () => ({}),
      reportCampaignCheckout: async () => {},
    },
    '@/lib/affiliate-discount': {
      affiliateDiscountQuote: async () => null,
      friendDiscountQuote: async () => null,
      pickBestReferralQuote: () => null,
      resolveCheckoutDiscount: () => null,
      checkoutDiscount: () => null,
      isInvalidRequest: () => false,
    },
    '@/lib/stripe-prices': { checkoutPriceId: () => 'price_test' },
    '@/lib/renewal-terms': { checkoutRenewalTerms: async () => null },
  }
  const url = new URL('../src/pages/api/subscription/checkout_sessions.ts', import.meta.url)
  const { outputText } = ts.transpileModule(await readFile(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  })
  const module = { exports: {} }
  const requireFromFile = createRequire(url)
  new Function('require', 'module', 'exports', outputText)(
    (name) => {
      if (Object.hasOwn(mocks, name)) return mocks[name]
      if (name.startsWith('@/')) throw new Error(`unmocked ${name}`)
      return requireFromFile(name)
    },
    module,
    module.exports
  )
  return { handler: module.exports.default, sessions }
}

async function returnsFor(headers, locale = 'de') {
  const { handler, sessions } = await checkoutRoute()
  const res = {
    statusCode: 200,
    setHeader() {},
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    },
    end() {
      return this
    },
  }
  await handler(
    { method: 'POST', headers, cookies: {}, body: { lookupKey: 'premium', locale }, user: { email: 'buyer@example.com' } },
    res
  )
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  const [session] = sessions
  return [new URL(session.success_url).origin, new URL(session.cancel_url).origin, session.success_url]
}

test('a buyer returns to the site host they started on, the .ai hosts included, in their language', async () => {
  for (const origin of ['https://www.enconvo.com', 'https://enconvo.com', 'https://www.enconvo.ai', 'https://enconvo.ai', 'https://test.enconvo.com']) {
    const [success, cancel, successUrl] = await returnsFor({ origin })
    assert.equal(success, origin)
    assert.equal(cancel, origin)
    assert.ok(successUrl.startsWith(`${origin}/de/pay_success?success=true&session_id={CHECKOUT_SESSION_ID}`), successUrl)
  }
})

test('a request with no Origin (the app with its Bearer token) gets working return pages on www', async () => {
  const [success, cancel, successUrl] = await returnsFor({}, 'en')
  assert.equal(success, 'https://www.enconvo.com')
  assert.equal(cancel, 'https://www.enconvo.com')
  assert.ok(successUrl.startsWith('https://www.enconvo.com/pay_success?'), successUrl)
})

test('any other Origin returns to www, never to the host it names', async () => {
  for (const origin of ['https://evil.example', 'https://www.enconvo.com.evil.example', 'http://www.enconvo.com', 'null', 'javascript:alert(1)']) {
    const [success, cancel] = await returnsFor({ origin })
    assert.equal(success, 'https://www.enconvo.com', origin)
    assert.equal(cancel, 'https://www.enconvo.com', origin)
  }
})
