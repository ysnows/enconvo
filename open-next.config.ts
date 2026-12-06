import { defineCloudflareConfig } from '@opennextjs/cloudflare'
import r2IncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache'
import memoryQueue from '@opennextjs/cloudflare/overrides/queue/memory-queue'

// How the Next.js build runs on Cloudflare Workers (wrangler.jsonc). The pages that refresh every
// hour keep their rendered copies in R2, and the Worker renders a page again through its own
// service binding (WORKER_SELF_REFERENCE) when its hour is up.
export default defineCloudflareConfig({
  incrementalCache: r2IncrementalCache,
  queue: memoryQueue,
})
