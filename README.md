# owlpay-sdk

Unofficial TypeScript SDK for the [OwlPay Harbor API](https://owlpay.com). Supports Node.js, Bun, Deno, and browsers.

## Requirements

Node.js ≥ 20, Bun, Deno, or any runtime with native `fetch` and `crypto.subtle`.

## Installation

```bash
npm install owlpay-sdk
# or
bun add owlpay-sdk
```

## Quick start

```ts
import { createOwlPaySDK } from 'owlpay-sdk';

const sdk = createOwlPaySDK(process.env.OWLPAY_API_KEY!, 'sandbox');

// Create a customer
const { data: customer } = await sdk.customers.create({
  type: 'individual',
  first_name: 'Alice',
  last_name: 'Smith',
  email: 'alice@example.com',
  phone_country_code: 'US',
  phone_number: '5550001234',
  birth_date: '1990-01-15',
});

// Get a quote
const { data: quotes } = await sdk.quotes.create({
  source: { asset: 'USDC', amount: 100 },
  destination: { country: 'NG', asset: 'NGN' },
});

// Create a transfer
const { data: transfer } = await sdk.transfers.create({
  quote_id: quotes[0]!.id,
  on_behalf_of: customer.uuid,
  application_transfer_uuid: crypto.randomUUID(),
});
```

## Environments

```ts
const sandbox    = createOwlPaySDK('key', 'sandbox');     // default
const production = createOwlPaySDK('key', 'production');
```

> **Note:** `sdk.faucet` and `sdk.transfers.simulatePaid/simulateCompleted` are sandbox-only and will throw if called against a production client.

## Services

| Property | Description |
|----------|-------------|
| `sdk.customers` | Create, retrieve, list and delete customers; agreement links |
| `sdk.bankAccounts` | Link bank accounts via widget |
| `sdk.cards` | Bind and manage debit cards |
| `sdk.wallets` | Create and manage crypto wallets |
| `sdk.quotes` | Get transfer quotes |
| `sdk.transfers` | Initiate and track transfers |
| `sdk.webhooks` | Manage webhook subscriptions |
| `sdk.faucet` | Claim test USDC (sandbox only) |

## Customers

```ts
// Individuals need first_name and last_name; businesses need company_name. Both need email.
const { data: business } = await sdk.customers.create({
  type: 'business',
  company_name: 'Harbor Demo LLC',
  email: 'finance@example.com',
});

// One page (the server sets the page size; read meta.per_page)
const { data, links, meta } = await sdk.customers.list({ type: 'business', status: 'verified', page: 1 });

// Every customer, page by page
for await (const customer of sdk.customers.iterate({ status: 'verified' })) {
  console.log(customer.uuid, customer.state);
}

// Or collect them into an array
const all = await sdk.customers.listAll({ created_from: '2026-01-01' });

// New agreement link (each call returns a new link)
const { data: { agreement_link } } = await sdk.customers.getAgreementLink(business.uuid, {
  redirect_url: 'https://example.com/onboarding-done',
});

// Delete (cannot be undone; later requests for this customer return 404)
await sdk.customers.delete(business.uuid);
```

`list` filters: `type`, `status`, `email`, `created_from`, `created_to` (dates as `YYYY-MM-DD`) and `page`. Filters left `undefined` are not sent.

Some Customer fields differ between OwlPay's API reference and its guides, so the SDK types them as optional:

- The verification link may come back as `verification_link` or `kyc_link`. Read `customer.verification_link ?? customer.kyc_link`.
- `state` (`not_started`, `in_progress`, `pending_review`, `verified`, `update_required`, `declined`, `suspended`) is documented in the guides only.
- `first_name`, `last_name` and `birth_date` are `null` or absent for business customers.
- `birth_date` is optional on create. The guides say individuals must send it; the reference says only KYC-delegated applications need it.

## Quote requirements

Before creating a transfer, call `getRequirements` with the quote ID to retrieve a JSON Schema describing exactly which fields are required for that corridor:

```ts
const schema = await sdk.quotes.getRequirements(quotes[0]!.id);
// schema is a JSON Schema Draft 2020-12 object — validate your transfer payload against it
```

## Pagination

Page-numbered list methods return a `Paginated<T>`: `{ data, links: { first, last?, prev, next }, meta: { current_page, per_page, from, to, last_page?, total?, path? } }`. `links.next` is `null` on the last page.

`sdk.customers` also has `iterate(params)` (an async iterator over every item) and `listAll(params)` (an array). They request `page=1, 2, ...` and stop when `links.next` is `null`, `meta.current_page` reaches `meta.last_page`, or a page is empty. They never assume a page size. API errors are thrown, not swallowed.

The same walker is exported for your own list calls:

```ts
import { paginate, collectAll } from 'owlpay-sdk';

const items = await collectAll(paginate((p) => sdk.customers.list(p), { type: 'individual' }));
```

`sdk.wallets.list()`, `sdk.wallets.getRecords()`, and `sdk.transfers.list()` accept optional pagination params:

```ts
const page1 = await sdk.wallets.list({ page: '1', per_page: '20' });
const records = await sdk.wallets.getRecords(walletUuid, { page: '2', per_page: '50' });
const transfers = await sdk.transfers.list({ page: '1', per_page: '10' });
```

`sdk.webhooks.list()` returns a `PaginatedResponse<WebhookSubscription>` with `links` (first/last/prev/next) and `meta` (current_page, per_page, from, to) fields.

## Webhook verification

Always verify incoming webhook payloads before processing. Signature verification confirms the request originated from OwlPay, but you should also implement idempotency (e.g. store processed event IDs) to guard against replay attacks.

```ts
import { verifyWebhookSignature } from 'owlpay-sdk';

// IMPORTANT: You must use express.raw() (not express.json()) so that req.body
// is the unparsed Buffer. Parsing the body before verification will break the
// HMAC check.
app.post('/webhooks/owlpay', express.raw({ type: '*/*' }), async (req, res) => {
  const valid = await verifyWebhookSignature(
    req.body,                                         // Buffer or string — must be raw
    req.headers['harbor-signature'] as string,        // "t=<timestamp>,v1=<hex>"
    process.env.OWLPAY_WEBHOOK_SECRET!,              // never log or hard-code this
  );

  if (!valid) return res.status(401).end();

  const event = JSON.parse(req.body.toString());
  // handle event.type ...
  res.status(200).end();
});
```

The function uses `crypto.subtle.verify` (HMAC-SHA256), which is constant-time in compliant runtimes. Harbor signs `{timestamp}.{body}` and sends the result as `t=<timestamp>,v1=<hex>` in the `harbor-signature` header.

### Webhook event types

| Event type | Description |
|------------|-------------|
| `*` | Subscribe to all events |
| `customer.kyc.verifying` | Customer KYC review started |
| `customer.kyc.verified` | Customer KYC approved |
| `customer.kyc.revoked` | Customer KYC revoked |
| `customer.kyc.rejected` | Customer KYC rejected |
| `customer.kyc.declined` | Customer KYC declined |
| `transfer.status.completed` | Transfer successfully completed |
| `transfer.status.expired` | Transfer expired before completion |
| `transfer.status.on_hold` | Transfer placed on hold |
| `transfer.status.pending_harbor` | Transfer awaiting Harbor processing |
| `transfer.status.rejected` | Transfer rejected |
| `wallet.balance.updated` | Wallet balance changed |

## Error handling

All methods throw on non-2xx responses. The error object includes `status` (HTTP code) and `body` (parsed response):

```ts
import type { OwlPayError } from 'owlpay-sdk';

try {
  await sdk.customers.get('unknown-uuid');
} catch (err) {
  const e = err as OwlPayError;
  console.error(e.status); // 404
  console.error(e.body);   // { message: "Not found", code: "..." }
}
```

Requests are automatically retried up to 3 times on `5xx` and `429` responses with exponential back-off. `Retry-After` headers are respected on 429 responses (both seconds and HTTP-date formats).

## Low-level client

```ts
import { OwlPayClient } from 'owlpay-sdk';

const client = new OwlPayClient('key', 'sandbox');
const data = await client.get<MyType>('/api/v1/some-endpoint');
await client.post('/api/v1/resource', { field: 'value' });
```

## TypeScript

All request and response shapes are fully typed. Import types directly:

```ts
import type {
  Customer,
  Transfer,
  CreateTransferRequest,
  WebhookEventType,
  OwlPayError,
} from 'owlpay-sdk';
```
