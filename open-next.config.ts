import { defineCloudflareConfig } from '@opennextjs/cloudflare'
import r2IncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache'
import { withRegionalCache } from '@opennextjs/cloudflare/overrides/incremental-cache/regional-cache'
import doQueue from '@opennextjs/cloudflare/overrides/queue/do-queue'

// How the Next.js build runs on Cloudflare Workers (wrangler.jsonc). The rendered pages are kept in R2,
// with a copy in each data center's cache (long-lived: until the page's hour is up, 30 minutes for
// pages that never refresh, and read again from R2 in the background on each hit). When a page's hour
// is up, a Durable Object (DOQueueHandler, exported by worker.ts) renders it again through the
// Worker's own service binding (WORKER_SELF_REFERENCE), once however many visitors ask for it.
export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(r2IncrementalCache, {
    mode: 'long-lived',
  }),
  queue: doQueue,
  // No cache interception (enableCacheInterception): it looks a page up under the visitor's preferred
  // language, so /changelog with a Japanese browser or NEXT_LOCALE=ja cookie would answer the Japanese
  // page at the English address.
})
