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
  source: { country: 'US', chain: 'ethereum', asset: 'USDC', amount: 100, type: 'individual' },
  destination: { country: 'NG', asset: 'NGN', type: 'individual' },
  on_behalf_of: customer.uuid,
});

// Create a transfer
const { data: transfer } = await sdk.transfers.create({
  quote_id: quotes[0]!.id,
  on_behalf_of: customer.uuid,
  application_transfer_uuid: crypto.randomUUID(),
  source: { payment_instrument: { address: '0xYourWallet' } },
  destination: { /* beneficiary and payout details: see "Quote requirements" */ },
});
```

## Environments

```ts
const sandbox    = createOwlPaySDK('key', 'sandbox');     // default
const production = createOwlPaySDK('key', 'production');
```

> **Note:** `sdk.faucet`, `sdk.transfers.simulatePaid/simulateSettled/simulateCompleted`, `sdk.depositAccounts.simulatePayment` and `sdk.balanceAccounts.simulatePayment` are sandbox-only and will throw if called against a production client.

## Services

| Property | Description |
|----------|-------------|
| `sdk.customers` | Create, retrieve, list and delete customers; agreement links; read and answer RFIs |
| `sdk.documents` | Upload, list and delete a customer's supporting documents |
| `sdk.businessOnboarding` | Verify business customers (KYB) |
| `sdk.individualOnboarding` | Verify individual customers in levels (graded KYC) |
| `sdk.bankAccounts` | Link bank accounts via widget; sync, reconnect and unlink them |
| `sdk.cards` | Bind, list and unlink cards |
| `sdk.wallets` | Create, list, update and delete crypto wallets |
| `sdk.quotes` | Get transfer quotes |
| `sdk.transfers` | Initiate, track and cancel transfers; payments, refunds and confirmations; gasless off-ramp; read and answer RFIs |
| `sdk.webhooks` | Manage webhook subscriptions |
| `sdk.faucet` | Claim test USDC or USDT (sandbox only) |
| `sdk.lookups` | List accepted countries, subdivisions, industries, occupations, job titles and identity documents |
| `sdk.recipients` | Save, list, update and delete payout destinations to reuse in transfers |
| `sdk.application` | Get your application's name and status |
| `sdk.depositAccounts` | Create and manage deposit accounts: bank deposits sent on as USDC |
| `sdk.balanceAccounts` | Request a USD balance account; balance, transactions and USDC top-ups |

`customers`, `wallets`, `transfers`, `webhooks`, `recipients` and `depositAccounts` have `get(id)` to fetch one item. For a bank account, use `sdk.bankAccounts.get(customerUuid, accountId)`.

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

## Documents

Upload a customer's supporting documents ahead of time, then attach them to transfers. Documents expire 7 days after upload.

```ts
import { readFile } from 'node:fs/promises';

// Current document types and file limits
const { data: { document_types, limits } } = await sdk.documents.types();

const { data: invoice } = await sdk.documents.upload(customer.uuid, {
  file: await readFile('invoice.pdf'), // Blob, File, Uint8Array (Buffer) or ArrayBuffer
  fileName: 'invoice.pdf',             // optional for a File, which has its own name
  document_type: 'INVOICE',
});

// Attach to an existing transfer, or send the IDs in compliance_document_ids to transfers.create
await sdk.transfers.attachDocuments(transfer.uuid, [invoice.id]);
const { data: attached } = await sdk.transfers.listDocuments(transfer.uuid);

// Every invoice of a customer, page by page. Also: list() for one page, listAll() for an array
for await (const doc of sdk.documents.iterate(customer.uuid, { document_type: 'INVOICE' })) {
  console.log(doc.id, doc.file_name, doc.expires_at);
}

// Only possible until the document is submitted for review
await sdk.documents.delete(customer.uuid, invoice.id);
```

- `description` is required when `document_type` is `ADDITIONAL_DOCUMENTS`. Keep it within 255 characters: OwlPay's documentation gives both 255 and 500 as the limit.
- OwlPay accepts PDF, JPG and PNG files up to 8 MB, and images of at least 100 KB. The SDK does not check this, so a rejected file throws an `OwlPayAPIError` with code `2005`. The SDK throws by itself only when the file has no name.
- `list` filters: `document_type`, `transfer_id` and `page`.

## Onboarding

Customers must be verified before they can transfer. They accept the agreement first (`agreement_link`), then you send their data. Harbor reviews it later, so follow the `status` with `get` or the `customer_onboarding.*` webhooks.

Individuals are verified in levels:

```ts
// Level 1: US residents only, no other fields
await sdk.individualOnboarding.start(customer.uuid, {
  kyc_level: 1,
  nationality: 'US',
  residence: { country: 'US', state: 'WA' },
});

const { data: standing } = await sdk.individualOnboarding.get(customer.uuid);
console.log(standing.status, standing.kyc_level, standing.next_level, standing.transfers_blocked);

// Level 1 to 2: send what level 1 did not collect
await sdk.individualOnboarding.upgrade(customer.uuid, {
  residence: { street: '200 Pine St', sub_street: 'Apt 5', city: 'Seattle', postal_code: '98101' },
  occupation: 'legislators_and_senior_officials',
  purpose_of_use: ['payments'],
  ssn: '123456789',
  identity_document: { type: 'PASSPORT', country: 'US', front: passportImageBase64 },
});

// Level 2 to 3: send a reason
await sdk.individualOnboarding.upgrade(customer.uuid, { reason: 'Higher monthly limit for contractor payouts.' });
```

You can also start at level 2, the only option outside the US. Send `ssn` for US residents and `tax_id` for everybody else.

Businesses send the company, its people and its documents in one request:

```ts
import type { StartBusinessOnboardingRequest } from 'owlpay-sdk';

const request: StartBusinessOnboardingRequest = {
  company,            // BusinessOnboardingCompany
  associated_persons, // AssociatedPerson[]: `type` decides which fields are required
  company_files: [{ file_type: 'corporate_registration_documents', files: [registrationPdfBase64] } /* , ... */],
};
await sdk.businessOnboarding.start(business.uuid, request);

const { data: onboarding } = await sdk.businessOnboarding.get(business.uuid);
if (onboarding.status === 'action_required') {
  console.log(onboarding.pending_requirements); // [{ resultCode: 109, description: '...' }]
  await sdk.businessOnboarding.update(business.uuid, correctedRequest); // all three sections, see below
}
```

- **Corrections replace data.** Each section you pass to `businessOnboarding.update` replaces the stored one completely. OwlPay's reference says the others do not change, but its guide says the whole request is replaced, so send all three sections. `individualOnboarding.resubmit` replaces the whole submission, so send every field again.
- Files are base64 strings of at most 10 MB decoded. OwlPay's guides ask for at least 100 KB, and at most 8 MB for identity documents. Raise `timeoutMs` for large files.
- The SDK never puts request data, such as an SSN or a file, in its error messages. An `OwlPayAPIError` has the message and `body` that OwlPay sent.

## Requests for information (RFI)

Harbor can ask for more information about a customer or a transfer. Follow the `customer.rfi.raised` and `transfer.status.request_for_information` webhooks. Then send the person to the hosted page (`rfi_link`), which works for every RFI, or show the questions in your own app:

```ts
import { readFile } from 'node:fs/promises';

const { data: rfi } = await sdk.customers.getRfi(customer.uuid); // throws code 2001 when no RFI is open
if (rfi.status === 'pending') {
  for (const { key, label, type, required, options, limit } of rfi.questions) {
    const maxFiles = Array.isArray(limit) ? undefined : limit.count?.max; // [] when there are no limits
    console.log(key, label, type, required, options, maxFiles);
  }

  // Use each question's `key`. An RFI can be answered only once, so send everything in one call
  await sdk.customers.answerRfi(customer.uuid, {
    answers: { '1': 'Personal savings', '3': 'SALARY' }, // an array for multi_select questions
    files: { '2': [{ file: await readFile('statement.pdf'), fileName: 'statement.pdf' }] },
  });
}

// A transfer works the same way. Its payment network RFIs (type 'cpn') take one file per question, not an array
const { data: transferRfi } = await sdk.transfers.getRfi(transfer.uuid);
console.log(transferRfi.type, transferRfi.expire_date);
await sdk.transfers.answerRfi(transfer.uuid, {
  answers: { SOURCE_OF_FUNDS: 'Business revenue' },
  files: { PROOF_OF_FUNDS: { file: await readFile('proof.pdf'), fileName: 'proof.pdf' } },
});
```

- When `status` is `requires_manual_review`, only the hosted page works. Answering with the API throws a `409`.
- A `File` needs no `fileName`. For other inputs the SDK throws before sending when the name is missing.
- Each file can be up to 20 MB (PDF, JPG, PNG, DOC or DOCX), and the question's `limit` can be stricter. The SDK does not check this. A rejected answer throws an `OwlPayAPIError` with status `422`; look for the reasons in `errors` and in `details` of the error `body`.

## Bank accounts and cards

```ts
// Send the customer to the widget to link a bank account
const { data: widget } = await sdk.bankAccounts.getWidgetUrl(customer.uuid, {
  redirect_url: { success: 'https://example.com/linked', failed: 'https://example.com/failed' },
});
console.log(widget.widget_url);

const { data: bankAccounts } = await sdk.bankAccounts.list(customer.uuid);
for (const account of bankAccounts) {
  console.log(account.id, account.institution_name, account.last4_digits, account.connection_status);
}

// Start a sync. It runs in the background
await sdk.bankAccounts.sync(customer.uuid);

// `connection_status` is not `CONNECTED`: send the customer to a widget that reconnects the account
const { data: update } = await sdk.bankAccounts.getUpdateWidgetUrl(customer.uuid, 'clbacc_...');
console.log(update.widget_url);

// Bind a card: send the customer to `url`. Then list the cards and their status
const { data: card } = await sdk.cards.bind(customer.uuid, {
  redirect_url: { success: 'https://example.com/bound', failed: 'https://example.com/failed' },
});
console.log(card.url);
const { data: cards } = await sdk.cards.list(customer.uuid);
console.log(cards[0]?.status, cards[0]?.last4_digits);

// Unlink a bank account or a card
await sdk.bankAccounts.unlink(customer.uuid, 'clbacc_...');
await sdk.cards.unlink(customer.uuid, 'card_...');
```

- `unlink` throws an `OwlPayAPIError` with status `409` while a transfer that uses the bank account or card is not finished. `body.details.transfer_uuids` lists those transfers. Try again when they have finished.
- Unlinking the last account of a bank connection removes the connection too. If the customer links the bank again, its accounts get new IDs.

## Wallets

```ts
const { data: wallet } = await sdk.wallets.create({
  chain: 'ethereum',
  description: 'Treasury',
  application_reference_id: 'wallet-001',
});

// Send both fields every time: Harbor clears the one you leave out to null
await sdk.wallets.update(wallet.uuid, {
  description: 'Main treasury',
  application_reference_id: wallet.application_reference_id,
});

// Every wallet, page by page
for await (const w of sdk.wallets.iterate()) {
  console.log(w.uuid, w.address);
}

// One balance per asset, as decimal strings
const { data: balances } = await sdk.wallets.getBalances(wallet.uuid);
console.log(balances[0]?.asset, balances[0]?.total_amount);

await sdk.wallets.delete(wallet.uuid);
```

`meta_data` can only be set on create. `update` still accepts it so that existing code compiles, but does not send it.

## Test funds

`sdk.faucet.claim` sends testnet USDC or USDT to an address. It works in the sandbox only:

```ts
const claim = await sdk.faucet.claim({
  currency: 'USDC',
  chain: 'ethereum',
  address: wallet.address,
  amount: '100.00',
});
console.log(claim.reference_id, claim.daily_remaining); // top-level fields, no `data`
```

`amount` is a string from `0.01` to `500.00` with at most 2 decimals. Each application gets 500 per chain and currency per day, reset at midnight UTC; over that, the call throws an `OwlPayAPIError` with code `7001`. USDT is only available on `ethereum`. `sdk.faucet.claimUsdc` still works but is deprecated.

## Deposit accounts

A deposit account is a bank account for one verified customer. OwlPay converts each deposit to USDC and sends it to the `destination`.

```ts
const { data: depositAccount } = await sdk.depositAccounts.create(customer.uuid, {
  source_country: 'US',
  destination: {
    type: 'external_address', // or { type: 'wallet', wallet_uuid }
    chain: 'ethereum',
    address: '0xYourWallet',
    transfer_purpose: 'TRANSFER_TO_OWN_ACCOUNT', // any other purpose also needs is_self_transfer and beneficiary_info
    beneficiary_receiving_wallet_type: 'non_custodial',
    beneficiary_institution_name: 'Self-hosted wallet',
  },
  commission: { percentage: 0.5 },
});

// Bank details for the payer: null until the status is 'active'
const { data: current } = await sdk.depositAccounts.get(depositAccount.id);
console.log(current.status, current.deposit_instructions?.account_number);

// Every deposit account of the customer, page by page
for await (const item of sdk.depositAccounts.iterate(customer.uuid)) {
  console.log(item.id, item.status);
}

// Sandbox only: simulate a deposit into an active account
await sdk.depositAccounts.simulatePayment(depositAccount.id, { amount: 1000, method: 'DOMESTIC_WIRE' });

// Close the account. This cannot be undone.
await sdk.depositAccounts.update(depositAccount.id, { status: 'disabled' });
```

`update` also changes the `destination` or the `commission`. Send the full `destination`: OwlPay does not document what happens to fields you leave out. It replaces the whole commission, so a field you leave out is reset to zero. The commission of a deposit account comes back as numbers, as OwlPay documents it, not as decimal strings.

## Balance accounts

A balance account holds a USD balance for one customer. Every method takes the customer's uuid.

```ts
await sdk.balanceAccounts.request(customer.uuid, { topup_fee: { fixed: '5.00', bps: 0 } }); // topup_fee is optional

// Bank details and balance exist only when the status is 'active'
const { data: balanceAccount } = await sdk.balanceAccounts.get(customer.uuid);
if (balanceAccount.status === 'active') {
  console.log(balanceAccount.account_number, balanceAccount.balance.spendable);
} else {
  console.log(balanceAccount.status, balanceAccount.unavailable_reason);
}

// Top up with USDC: only on the listed chains, and at least `minimum`
const { data: addresses, minimum } = await sdk.balanceAccounts.getDepositAddresses(customer.uuid);
console.log(addresses[0]?.address, addresses[0]?.chains, minimum);

// One page, then the next one
const latest = await sdk.balanceAccounts.listTransactions(customer.uuid, { limit: 50 });
const older = latest.next_cursor
  ? await sdk.balanceAccounts.listTransactions(customer.uuid, { limit: 50, cursor: latest.next_cursor })
  : null;
console.log(latest.data.length, older?.data.length);

// Every item, page by page, or in one array
for await (const transaction of sdk.balanceAccounts.iterateTransactions(customer.uuid)) {
  console.log(transaction.type, transaction.amount); // signed decimal string
}
const allTransactions = await sdk.balanceAccounts.listAllTransactions(customer.uuid);

// USDC top-ups work the same way: listCryptoDeposits, iterateCryptoDeposits and listAllCryptoDeposits
const { data: cryptoDeposits } = await sdk.balanceAccounts.listCryptoDeposits(customer.uuid, { limit: 50 });
console.log(allTransactions.length, cryptoDeposits[0]?.status, cryptoDeposits[0]?.tx_hash);

// Sandbox only: simulate a bank transfer into an active account
await sdk.balanceAccounts.simulatePayment(customer.uuid, { amount: 3000 });
```

`next_cursor` is `null` on the last page. These lists return a `CursorPage<T>`: `{ data, next_cursor }`. The iterators stop when `next_cursor` is `null` or missing, or repeats a cursor that was already used. They do not throw when a cursor is missing or repeated, so a list can then be incomplete. The walker is exported as `paginateCursor`.

## Quotes

`sdk.quotes.create` returns one quote per payment method. Set either `source.amount` or `destination.amount`, not both.

- OwlPay requires `source.country`, `source.type` and `destination.type`. The SDK keeps them optional in 1.x so that existing code compiles.
- Request amounts are numbers. Response amounts and rates are decimal strings, and the SDK never parses them.
- With `on_behalf_of`, each quote has `customer_limits`. A `*_limit` of `0` means no limit, so check it before the matching `*_remaining`:

```ts
const limits = quotes[0]!.customer_limits;
const hasDailyLimit = limits !== undefined && Number(limits.daily_limit) !== 0;
if (hasDailyLimit) console.log(limits.daily_remaining);
```

- `payment_method` and the fee `type` are open unions: OwlPay can return values that the SDK does not list.

## Quote requirements

Before creating a transfer, call `getRequirements` with the quote ID to retrieve a JSON Schema describing exactly which fields are required for that corridor:

```ts
const schema = await sdk.quotes.getRequirements(quotes[0]!.id);
// schema is a JSON Schema Draft 2020-12 object — validate your transfer payload against it
console.log(schema.title);    // route name, e.g. 'HK_WIRE'
console.log(schema.required); // e.g. ['quote_id', 'source', 'destination', ...]

const destination = schema.properties?.destination?.properties ?? {};
const acceptsReference = 'payment_reference' in destination;
```

The return type is `QuoteRequirements`. Keywords it does not name are typed `unknown`.

## Transfers

The fields to send depend on the quote. This is an off-ramp that pays out by wire:

```ts
await sdk.transfers.create({
  quote_id: quotes[0]!.id,
  on_behalf_of: customer.uuid,
  application_transfer_uuid: crypto.randomUUID(),
  source: { payment_instrument: { address: '0xYourWallet' } }, // or { wallet_uuid } where the schema allows it
  destination: {
    beneficiary_info: {
      beneficiary_name: 'Chan Tai Man',
      beneficiary_dob: '1990-01-01',
      beneficiary_id_doc_number: 'A1234567',
      beneficiary_address: { street: '1 Example Road', city: 'Hong Kong', country: 'HK' },
    },
    payout_instrument: {
      account_holder_name: 'CHAN TAI MAN',
      bank_name: 'Example Bank',
      account_number: '123456789012',
      swift_code: 'HSBCHKHH',
    },
    transfer_purpose: 'FAMILY_MAINTENANCE',
  },
  refund_address: '0xYourWallet', // optional; never triggers a refund by itself
});
```

`recipient_id`, `compliance_document_ids` and `card_binding: { success_url, failure_url }` are optional. OwlPay requires `destination`; the SDK keeps it optional in 1.x.

List transfers one page at a time, or walk every page:

```ts
const { data: page, meta: pageMeta } = await sdk.transfers.list({ status: 'completed', type: 'off-ramp', page: 1 });

for await (const item of sdk.transfers.iterate({ created_from: '2026-01-01', created_to: '2026-01-31' })) {
  console.log(item.uuid, item.status);
}

// After a timeout, check whether the create was accepted: an empty array means there is no such transfer
const matches = await sdk.transfers.listAll({ application_transfer_uuid: 'your-transfer-uuid' });
```

`list` filters: `status`, `type`, `created_from`, `created_to` (dates as `YYYY-MM-DD`, inclusive), `application_transfer_uuid`, `on_behalf_of` and `page`. The page size is fixed by OwlPay.

### Transfer actions

```ts
import { writeFile } from 'node:fs/promises';

// Cancel an off-ramp or swap that has not received funds. Cannot be undone, and later deposits are not detected
await sdk.transfers.cancel(transfer.uuid);

// Payments: `type` decides which fields there are
const { data: payments } = await sdk.transfers.listPayments(transfer.uuid);
for (const payment of payments) {
  if (payment.type === 'crypto') console.log(payment.amount, payment.sender_address, payment.tx_hash);
  else console.log(payment.amount, payment.sender.name, payment.imad ?? payment.ach_trace_number);
}

const { data: refunds } = await sdk.transfers.listRefunds(transfer.uuid); // only OwlPay Support can start a refund
console.log(refunds[0]?.status, refunds[0]?.tracking_number);

// PDF of a completed transfer, as a Uint8Array. Throws a 422 when there is none
await writeFile('confirmation.pdf', await sdk.transfers.getPaymentConfirmation(transfer.uuid));

// New link for the recipient of a debit card payout. The old one stops working. Once every 5 minutes at most
const { data: { card_binding_url } } = await sdk.transfers.reissueCardBinding(transfer.uuid);

// Limits, chains, Travel Rule fields and RTP support
const { data: onRampRoutes } = await sdk.transfers.getDepositSettings();
const { data: offRampRoutes } = await sdk.transfers.getWithdrawalSettings();
const { data: chains } = await sdk.transfers.getSupportedChains(); // { withdraw: [...], deposit: [...] }
const { data: { travel_rule } } = await sdk.transfers.getTravelRule(); // a JSON Schema
const { data: rtp } = await sdk.transfers.checkRtpSupport('021000021');
console.log(card_binding_url, onRampRoutes[0]?.source_amount.max, offRampRoutes[0]?.source_amount.max);
console.log(chains.withdraw, travel_rule.required, rtp.supported);

// Sandbox only
await sdk.transfers.simulatePaid(transfer.uuid);      // on-ramp by wire, RTP or ACH push: the payment arrived
await sdk.transfers.simulateSettled(transfer.uuid);   // skip the settlement of an ACH pull
await sdk.transfers.simulateCompleted(transfer.uuid); // the payout was made
```

`cancel` returns a `CancelledTransfer`, which is not assignable to `Transfer`: its payment details can be `null` or missing. The refund `status` and `refund_type` are open unions, because OwlPay can add values. You can compare them with a listed value, but that does not narrow the type, and TypeScript does not report a misspelled value. An exhaustive `switch` needs a `default` case.

### Gasless off-ramp

When a transfer was quoted with `gas_fee_payer: 'owlpay'`, the customer signs the payment and OwlPay broadcasts it and pays the gas. `scheme` tells what to sign:

```ts
import type { BroadcastGaslessRequest } from 'owlpay-sdk';

const { data: instructions } = await sdk.transfers.getGaslessSigningInstructions(transfer.uuid);

let request: BroadcastGaslessRequest;
if (instructions.scheme === 'eip3009') {
  const { domain, types, primary_type, message } = instructions.eip3009;
  const authorization = { ...message, from: customerAddress }; // OwlPay's message has no `from`
  const signature = await signTypedData({ domain, types, primaryType: primary_type, message: authorization });
  request = { chain: instructions.chain, authorization, signature };
} else {
  request = { chain: instructions.chain, transaction: await signSolanaTransaction(instructions.svm) }; // base64
}

const broadcast = await sdk.transfers.broadcastGasless(transfer.uuid, request); // moves money
if (broadcast.message === undefined) console.log(broadcast.data.transaction_hash);
else console.log('Outcome not known yet:', broadcast.message); // do not sign again, follow the transfer status
```

`signTypedData` and `signSolanaTransaction` stand for your wallet library. Send every number in `authorization` as a decimal string, not as a `bigint`.

Ask the customer to sign again only after an `OwlPayAPIError` with code `3097`, which means that nothing was sent. If you pass your own idempotency key, use a new one for the new signature. After code `3092` or `2004`, a timeout, a network error or a `5xx`, the payment may already be on chain: do not sign again, and follow the transfer status.

## Lookups

Lists of the values that OwlPay accepts, mostly for onboarding. They change over time, so read them instead of hard-coding the values:

```ts
const { data: { withdraw } } = await sdk.lookups.getSupportedSourceCountries(); // ['US', 'TW', ...]

// Business onboarding
const { data: industries } = await sdk.lookups.getIndustries('US'); // send the `value`, not the `label`
const { data: jobTitles } = await sdk.lookups.getJobTitles();
const { data: states } = await sdk.lookups.getSubdivisions('US');
const { data: businessDocuments } = await sdk.lookups.getIdentityDocuments('US');

// Graded individual onboarding
const { data: occupations } = await sdk.lookups.getOccupations();
const { data: servedStates } = await sdk.lookups.getIndividualSubdivisions('US');
const { data: individualDocuments } = await sdk.lookups.getIndividualIdentityDocuments('US');
```

Countries are ISO 3166-1 alpha-2 codes. The two `getIndividual...` lists are narrower than the general ones: graded individual onboarding rejects values that are not in them. `getJobTitles` is documented in OwlPay's guides but not in its API reference.

## Recipients

A recipient is a saved payout destination. `payload` is a flat map of `destination.*` paths, the same fields that `sdk.quotes.getRequirements` lists for a transfer:

```ts
const { data: recipient } = await sdk.recipients.create({
  name: 'Sam Rivera - SPEI', // unique within your application
  payload: {
    'destination.beneficiary_info.beneficiary_name': 'Sam Rivera',
    'destination.beneficiary_info.beneficiary_address.country': 'MX',
    'destination.payout_instrument.mx_clabe': '032180000118359719',
    'destination.transfer_purpose': 'FAMILY_MAINTENANCE',
    'destination.is_self_transfer': false,
  },
});

// A payload replaces the saved one in full, so send every path. Leave it out to change only the name.
await sdk.recipients.update(recipient.uuid, {
  payload: { ...recipient.payload, 'destination.transfer_purpose': 'SALARY' },
});

// Every recipient, page by page
for await (const { uuid, name } of sdk.recipients.iterate()) {
  console.log(uuid, name);
}

await sdk.recipients.delete(recipient.uuid);
```

To pay a recipient, send its `uuid` as `recipient_id` in `sdk.transfers.create`. Fields you send in `destination` override the saved ones for that transfer.

- OwlPay does not check the paths when you save a recipient. A misspelled path is saved without an error and never used.
- A recipient is for one route: one country and one payment method. Save a separate recipient for each route.
- `list({ page })`, `iterate()` and `listAll()` work as described in [Pagination](#pagination).

## Application info

```ts
const { data: app } = await sdk.application.getInfo();
console.log(app.name, app.is_active, app.is_fee_configured);
```

## Pagination

Page-numbered list methods return a `Paginated<T>`: `{ data, links: { first, last?, prev, next }, meta: { current_page, per_page, from, to, last_page?, total?, path? } }`. `links.next` is `null` on the last page.

`sdk.customers`, `sdk.wallets`, `sdk.transfers`, `sdk.recipients`, `sdk.documents` and `sdk.depositAccounts` also have `iterate(params)` (an async iterator over every item) and `listAll(params)` (an array). For `documents` and `depositAccounts`, pass the customer's uuid before `params`. They request `page=1, 2, ...` and stop when `links.next` is `null`, `meta.current_page` reaches `meta.last_page`, or a page is empty. They never assume a page size. API errors are thrown, not swallowed.

A malformed page also stops the walk, without an error: `data` is not an array, `links.next` is missing, or `meta.current_page` is missing or is not the page that was requested. `listAll` then returns only the items read so far. If you must know that a list is complete, compare its length with `meta.total` from `list()`, on endpoints that send it.

The same walker is exported for your own list calls:

```ts
import { paginate, collectAll } from 'owlpay-sdk';

const items = await collectAll(paginate((p) => sdk.customers.list(p), { type: 'individual' }));
```

`sdk.wallets.list()` and `sdk.wallets.getRecords()` accept optional pagination params:

```ts
const page1 = await sdk.wallets.list({ page: 1, per_page: 20 }); // strings work too
const records = await sdk.wallets.getRecords(walletUuid, { page: '2', per_page: '50' });
```

`sdk.webhooks` has `list({ page })`, `iterate()` and `listAll()` too. Its pages have no `meta.last_page` or `meta.total`. A `Paginated<T>` can be passed wherever a `PaginatedResponse<T>` is expected.

## Webhook subscriptions

```ts
// Leave notification_types out to receive every event
const { data: subscription } = await sdk.webhooks.create({
  endpoint: 'https://example.com/webhooks/owlpay',
  notification_types: ['customer.*', 'transfer.status.completed'],
});
// Store subscription.callback_secret now: it verifies incoming webhooks. Never log it.

// Rename, enable or disable. Harbor needs both fields every time.
await sdk.webhooks.update(subscription.uuid, { name: 'Production events', enabled: false });

// Every subscription, page by page
for await (const { uuid, endpoint } of sdk.webhooks.iterate()) {
  console.log(uuid, endpoint);
}

await sdk.webhooks.delete(subscription.uuid);
```

`endpoint` and `notification_types` cannot be changed. Create a new subscription and delete the old one instead.

`callback_secret` is documented in OwlPay's guides but not in its API reference, so it is typed as optional.

## Webhook verification

Verify every webhook before you process it. `parseWebhookEvent` checks the signature and returns a typed event, or throws an `OwlPayWebhookError`:

```ts
import express from 'express';
import { isTransferEvent, isWebhookEvent, OwlPayWebhookError, parseWebhookEvent } from 'owlpay-sdk';
import type { WebhookEvent } from 'owlpay-sdk';

const app = express();

// IMPORTANT: use express.raw(), not express.json(). The signature covers the raw body,
// so parsing the body first breaks the check.
app.post('/webhooks/owlpay', express.raw({ type: '*/*' }), async (req, res, next) => {
  let event: WebhookEvent;
  try {
    event = await parseWebhookEvent(
      req.body,                                   // Buffer or string, must be raw
      req.headers['harbor-signature'] as string,  // "t=<timestamp>,v1=<hex>"
      process.env.OWLPAY_WEBHOOK_SECRET!,         // the subscription's callback_secret; never log it
      { toleranceSeconds: 300 },                  // reject webhooks signed more than 5 minutes ago
    );
  } catch (err) {
    if (!(err instanceof OwlPayWebhookError)) return next(err);
    console.warn('Webhook rejected:', err.reason);
    return res.status(400).end();
  }

  if (isTransferEvent(event)) {
    console.log(event.uuid, event.status); // typed as a transfer
  } else if (isWebhookEvent(event, 'bank_account.micro_deposit.received')) {
    console.log(event.amount, event.currency);
  }
  res.status(200).end();
});
```

`err.reason` is one of:

| Reason | Meaning |
|--------|---------|
| `malformed_header` | The `harbor-signature` header is missing, or is not `t=<timestamp>,v1=<hex>` |
| `signature_mismatch` | Wrong secret, or the body is not the raw body that was signed |
| `timestamp_outside_tolerance` | The signature is valid, but the timestamp is further from now than `toleranceSeconds` |
| `invalid_json` | The signature is valid, but the body is not a JSON object with an `event` name |

If you only need a yes or no, `verifyWebhookSignature` takes the same arguments and returns a `Promise<boolean>`. Both compute one HMAC-SHA256 per request with `crypto.subtle` and compare it without stopping at the first difference. Harbor signs `{timestamp}.{body}`.

### Old webhooks

A valid signature does not expire, so anyone who captures a webhook can send it again. Pass `toleranceSeconds` to reject old ones. We recommend `300`. It is off by default.

> **Note:** OwlPay does not document the unit of the timestamp `t`. The SDK assumes Unix seconds, which matches OwlPay's example. If `t` were in milliseconds, `toleranceSeconds` would reject every webhook, so check that a real sandbox webhook passes before you turn it on in production.

### Duplicate deliveries

Harbor can deliver the same webhook more than once. It retries when you do not answer with a 2xx within 10 seconds, so make the handler safe to run twice. Webhooks carry no delivery ID. To recognise one you have already processed, store a key made of `uuid`, `event` and, where present, `updated_at`. `bank_account.micro_deposit.received` has no `uuid`.

### Event types

The body has no envelope: the fields of the customer or transfer sit at the top level, next to `event`.

| Guard | Events | Payload type |
|-------|--------|--------------|
| `isCustomerEvent(event)` | `customer.*` | `CustomerWebhookEvent`: the `Customer` fields plus `kyc_level` |
| `isTransferEvent(event)` | `transfer.*` | `TransferWebhookEvent`: the `Transfer` fields |
| `isWebhookEvent(event, name)` | The one event you name | The type for that event |
| | Everything else | `UnknownWebhookEvent`: `event` is a `string`, other fields are `unknown` |

Use the guards rather than `event.event === '...'`, which cannot rule out `UnknownWebhookEvent`. Only `event` is checked at runtime. The other fields are typed from OwlPay's documentation, not validated.

`notification_types` accepts these names, and any other string:

| Group | Events |
|-------|--------|
| Everything | `*` |
| `customer.*` | `customer.agreement.accepted`, `customer.agreement.update_required`, `customer.kyc.verifying`, `customer.kyc.verified`, `customer.kyc.rejected`, `customer.kyc.declined`, `customer.kyc.revoked`, `customer.kyc_level.changed`, `customer.rfi.raised`, `customer.rfi.resolved` |
| `customer_onboarding.*` | `customer_onboarding.submitted`, `customer_onboarding.action_required`, `customer_onboarding.verified`, `customer_onboarding.declined`, `customer_onboarding.failed` |
| `transfer.*` | `transfer.deposit.created`, `transfer.source_received`, `transfer.source_authorized`, `transfer.status.pending_harbor`, `transfer.status.pending_external`, `transfer.status.on_hold`, `transfer.status.request_for_information`, `transfer.status.completed`, `transfer.status.rejected`, `transfer.status.expired`, `transfer.status.refunded`, `transfer.status.cancelled` |
| `transfer.sub_status.*` | `transfer.sub_status.awaiting_settlement`, `transfer.sub_status.cpn_rfi`, `transfer.sub_status.cpn_rfi_submitted`, `transfer.sub_status.pending_sender_info`, `transfer.sub_status.awaiting_customer_authorization` |
| `deposit_account.*` | `deposit_account.activated`, `deposit_account.failed`, `deposit_account.disabled` |
| `bank_account.*` | `bank_account.micro_deposit.received` |
| `wallet.*` | `wallet.balance.updated` |
| `balance_account.*` | `balance_account.activated`, `balance_account.unavailable` |
| `balance.*` | `balance.topped_up`, `balance.refunded`, `balance.returned`, `balance.debited`, `balance.crypto_deposit.updated` |
| `payment_intent.*` | `payment_intent.status.pending_harbor`, `payment_intent.status.on_hold`, `payment_intent.status.request_for_information`, `payment_intent.status.completed`, `payment_intent.status.expired`, `payment_intent.status.pending_broadcast_confirmation`, `payment_intent.status.reject` |
| `settlement.*` | `settlement.status.held`, `settlement.status.completed`, `settlement.status.rejected`, `settlement.status.failed` |
| `settlement_setting.*` | `settlement_setting.disabled` |

A rejected transfer sends `transfer.status.rejected`, but its `status` is `reject`.

## Error handling

Every failed request throws an `OwlPayError`, and so does a rejected webhook. Use `instanceof` to tell the cases apart:

| Class | Thrown when | Extra fields |
|-------|-------------|--------------|
| `OwlPayError` | Base class of all the others. Thrown directly only when a 2xx response is not valid JSON | `status?`, `code?`, `body?` |
| `OwlPayAPIError` | The API answered with a non-2xx status, or with code `2004` (see [Idempotency keys](#idempotency-keys)) | `status`, `code?`, `errorType?`, `errors?`, `body`, `headers` |
| `OwlPayRateLimitError` | The rate limit was hit (extends `OwlPayAPIError`) | same as `OwlPayAPIError` |
| `OwlPayTimeoutError` | No complete response within `timeoutMs` | |
| `OwlPayNetworkError` | The connection failed | `cause` (the original error) |
| `OwlPayWebhookError` | `parseWebhookEvent` rejected a webhook (see [Webhook verification](#webhook-verification)) | `reason` |

```ts
import { OwlPayAPIError, OwlPayNetworkError, OwlPayRateLimitError, OwlPayTimeoutError } from 'owlpay-sdk';

try {
  await sdk.customers.get('unknown-uuid');
} catch (err) {
  if (err instanceof OwlPayRateLimitError) {
    // still rate limited after the retries; try again later
  } else if (err instanceof OwlPayAPIError) {
    console.error(err.status);    // 422
    console.error(err.code);      // 2005 (a number; branch on this, not on the message)
    console.error(err.errorType); // 'general.validation_error'
    console.error(err.errors);    // { email: ['...'] } or { '/destination/beneficiary_info': ['...'] }
    console.error(err.body);      // parsed JSON, or the raw text when the response is not JSON
  } else if (err instanceof OwlPayTimeoutError || err instanceof OwlPayNetworkError) {
    // no complete response, so a create or update may still have gone through
  } else {
    throw err;
  }
}
```

Check `OwlPayRateLimitError` before `OwlPayAPIError`, because it is a subclass. Existing `err as OwlPayError` casts still work. The codes are listed in OwlPay's [error code table](https://harbor-developers.owlpay.com/docs/error-codes).

### Invalid IDs

An ID that is empty, `.` or `..` would change which endpoint a request reaches. Methods that take an ID reject with a plain `Error` in that case, and send nothing. The same goes for a path with an empty, `.` or `..` segment that you pass to the [low-level client](#low-level-client), including a trailing slash. A path must also start with `/`, because it is joined straight onto the host. Other values are not checked, so validate IDs that come from your users.

### Retries and timeouts

Rate limits, `5xx` responses, code `2004`, timeouts and network errors are retried up to 3 times, for every method. The wait is about 1s, 2s, then 4s (with jitter), or the `Retry-After` header when the response has one. Other `4xx` responses are never retried.

OwlPay reports its rate limit as a `403` with an HTML body, so a `403` that is not JSON counts as a rate limit, as does any `429`. A JSON `403` is a permission error and fails at once.

```ts
const sdk = createOwlPaySDK(process.env.OWLPAY_API_KEY!, 'production', {
  timeoutMs: 10_000, // per attempt, default 30 000
  maxRetries: 1,     // default 3; 0 disables retries
});
```

With the defaults, a call that times out on every attempt takes a little over two minutes to fail. Lower `timeoutMs` or `maxRetries` if you call the SDK from a request handler.

### Idempotency keys

Every POST, PATCH and PUT sends an `X-Idempotency-Key`, and all retries of one call reuse it. The key is a new UUID per call unless you pass your own as the last argument, which makes it safe to repeat the call yourself:

```ts
await sdk.quotes.create(quoteRequest, 'my-key');
```

`sdk.transfers.create` always uses `application_transfer_uuid` as the key. OwlPay answers a repeated key with the original response, even if the body changed, so use a new `application_transfer_uuid` when you correct a request.

If the first attempt is still being processed when a retry arrives, OwlPay answers with code `2004` and HTTP `400` or `202`. The SDK never returns that as a result. It retries with the same key, and throws an `OwlPayAPIError` with `code: 2004` and the real `status` when the retries run out.

After a timeout, a network error or code `2004`, the request may still go through. Repeating the call is only safe with the same key, so pass your own key to calls you may need to repeat (`transfers.create` already has `application_transfer_uuid`). A key generated by the SDK is not available to you, and calling again without one sends a new request.

### Changes in 1.3.1

These are type changes only. The values the SDK returns have not changed.

- `fiat_settlement_time_unit` on `QuoteItem` can be `'MINUTES'`, for example on `RTP` quotes. It was typed as always `'DAYS'`, so check the unit before you show a settlement time. Both settlement time units now use the new `SettlementTimeUnit` type, which accepts any string because OwlPay can add values.
- `destination_chain` and the `crypto_settlement_time_*` fields are optional on `QuoteItem`, because OwlPay leaves them out of fiat payout quotes. Code that reads them as always set needs an `undefined` check.
- `PaymentMethod` gains `ACH`, `FEDWIRE` and `FEDNOW`. A `Record` over it needs the new keys (or `Partial`).

### Changes in 1.3.0

- `LinkedBankAccount` now has the fields that OwlPay documents: `last4_digits`, `institution_name` and `connection_status`. Mocks and fixtures of this type must add them.
- `connection` is optional and deprecated on `LinkedBankAccount`, and 2.0.0 removes it. OwlPay documents flat fields instead, so code that read `account.connection.status` compiled but could throw at runtime. That code no longer compiles without a check: use `account.connection_status`, and `account.institution_name` for the bank. `is_syncing` and `last_synced_at` have no replacement.
- `LinkedBankAccount['type']` accepts any string, because OwlPay can add values. An exhaustive `switch` over it needs a default case, and assigning it to `'CHECKING' | 'SAVINGS'` no longer compiles. A `Record` over it still compiles, but a lookup gives `undefined` for a new value.

### Changes in 1.2.0

- `code` is now typed as `number`, which is what the API sends. It was typed as `string`.
- `status` is optional on `OwlPayError`, because timeouts and network errors have none. It is always set on `OwlPayAPIError`.
- `OwlPayError` is now a class, so `instanceof` works. It was only a type.
- More failures are retried: HTML `403` rate limits, code `2004`, timeouts and network errors. Set `maxRetries: 0` to turn retries off.
- A `202` with code `2004` now throws when the retries run out. It was returned as the result.
- `timeoutMs` now also covers reading the response body.
- `body` is the raw text when an error response is not JSON. It was `{ message: statusText }`.
- Timeouts and network failures throw `OwlPayTimeoutError` and `OwlPayNetworkError`. They were the runtime's own errors (`AbortError`, `TypeError`), and the original is now in `cause`.
- `faucet.claimUsdc` is now typed as `Promise<FaucetResponse>`, which is what the API sends. It was typed as `Promise<{ data: FaucetResponse }>`, but `data` was always `undefined` at runtime. Replace `res.data.amount` with `res.amount`. The returned value has not changed.
- `faucet.claimUsdc` is deprecated. Use `faucet.claim`, which also supports USDT.
- `wallets.update` no longer sends `meta_data`, because OwlPay accepts it only on create. It now accepts `application_reference_id`, and `null` for both fields. OwlPay clears a field you leave out, so a call with only `meta_data` clears both.
- `wallets.list` now returns `Paginated<Wallet>`, with `links` and `meta`, and accepts numbers as well as strings. Mocks, fallbacks and overrides that return only `data` must also return `links` and `meta`.
- `links.last` and `meta.path` are optional on `PaginatedResponse`, because some endpoints leave them out. Code that reads them as always set needs an `undefined` check.
- `cards.get` is deprecated and will be removed in 2.0.0, because OwlPay does not document it. Use `cards.list`.
- `transfers.list` returns `Paginated<Transfer>`, with `links` and `meta`. Its filters are typed. Passing a `Record<string, string>` still compiles but is deprecated, and `per_page` has no effect. Mocks and overrides that return only `data` must also return `links` and `meta`.
- `quotes.getRequirements` returns `QuoteRequirements`. It was `Record<string, unknown>`, and it is still indexable by any string.
- `PaymentMethod` and `QuoteFee.type` are open unions with more members. An exhaustive `switch` over them needs a `default` branch, and a `Record<PaymentMethod, ...>` needs the new keys (or `Partial`).
- `beneficiary_address.city` is optional in `CreateTransferRequest`, because some routes do not require it.
- `QuoteRequest` now names more of Harbor's fields, such as `gas_fee_payer` and `source.funding`. A plain `string` variable no longer fits the ones with fixed values.
- The low-level client accepts a `FormData` body, which it used to send as `{}`, and `responseType: 'bytes'`. See [Uploads and downloads](#uploads-and-downloads).
- A `204` response resolves to `undefined`. It used to throw, because the empty body is not valid JSON.
- `TransferStatus` and `TransferFee['type']` accept any string, because OwlPay can add values. `TransferStatus` also gains `pending_card_binding`, and `TransferFee['type']` gains `BLOCKCHAIN_NETWORK_FEE`. An exhaustive `switch` over either type needs a default case. A `Record` over either type needs the new key. A lookup in such a `Record` gives `undefined` for values that OwlPay adds later.
- `pending_customer_transfer_complete` and `pending_customer` are deprecated in `TransferStatus`. OwlPay does not document them, and 2.0.0 removes them.
- `verifyWebhookSignature` checks the raw bytes of a `Uint8Array`. It used to decode them first, so a body with invalid UTF-8 failed the check.
- `verifyWebhookSignature` throws a `TypeError` when the secret is not a non-empty string. It used `null` as the text `"null"`.
- `WebhookEventType` accepts any string, because OwlPay can add events. An exhaustive `switch` over it needs a default case, and a `Record` over it needs the new keys (or `Partial`). A lookup in such a `Record` gives `undefined` for events that OwlPay adds later.
- `webhooks.list` returns a page type with `links` and `meta` always set. Mocks and overrides that return only `data` must add them.
- `notification_types` is optional in `CreateSubscriptionRequest`, as in the API. Code that reads it from that type must handle `undefined`.
- An ID that is empty, `.` or `..` now throws before anything is sent. It used to reach another endpoint. See [Invalid IDs](#invalid-ids).

## Low-level client

```ts
import { OwlPayClient } from 'owlpay-sdk';

const client = new OwlPayClient('key', 'sandbox', { timeoutMs: 10_000 }); // same options as createOwlPaySDK
const data = await client.get<MyType>('/api/v1/some-endpoint');
await client.post('/api/v1/resource', { field: 'value' });
await client.put('/api/v1/resource/1', { field: 'value' });
```

### Uploads and downloads

Pass a `FormData` body to send `multipart/form-data`. Idempotency keys, retries and errors work as they do for JSON:

```ts
import { readFile } from 'node:fs/promises';

const form = new FormData();
form.append('document_type', 'INVOICE');
form.append('file', new Blob([await readFile('invoice.pdf')]), 'invoice.pdf'); // OwlPay checks the file extension
await client.post(`/api/v1/customers/${customerUuid}/documents`, form);
```

`timeoutMs` includes the time to send the file, so raise it for large files on slow connections.

Pass `responseType: 'bytes'` to `request` to get the response body as a `Uint8Array` instead of parsed JSON. Error responses still throw an `OwlPayAPIError`:

```ts
const pdf = await client.request('GET', `/api/v2/transfers/${transferUuid}/payment-confirmation`, undefined, {
  responseType: 'bytes',
});
```

A `204` response has no body, so it resolves to `undefined`:

```ts
await client.delete<void>(`/api/v1/wallets/${walletUuid}`);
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
