// Which Stripe customer an account's billing page opens. It imports nothing: the route hands
// over the customers it listed, and the tests hand over plain objects.

/** A subscription the account is being charged for, as the API Worker's webhook counts them. */
const CHARGING = new Set(['active', 'trialing', 'past_due'])

export interface BillingCustomer {
  id: string
  /** The subscriptions that haven't ended, when the list was asked to expand them. */
  subscriptions?: { data?: Array<{ status: string }> } | null
}

/**
 * The customer whose billing page the account opens, or null when it never paid through Stripe
 * (a free account, or a license from a code). One email can hold several customers, listed
 * newest first, and the one with a subscription is the one with something to manage. It is not
 * always the newest, as after a points pack bought later. First a customer whose subscription
 * is charging, then one whose subscription hasn't ended (paused, unpaid, incomplete), then the
 * newest. The API Worker picks the same way for the app (envonvo.api.workers,
 * src/controller/billing_portal.ts).
 */
export function billingCustomerId(customers: BillingCustomer[]): string | null {
  if (!customers.length) return null
  const charging = customers.find((customer) =>
    customer.subscriptions?.data?.some((subscription) =>
      CHARGING.has(subscription.status)
    )
  )
  const subscribed = customers.find(
    (customer) => (customer.subscriptions?.data?.length ?? 0) > 0
  )
  return (charging ?? subscribed ?? customers[0]).id
}
