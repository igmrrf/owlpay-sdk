// ─── Customer Types ───────────────────────────────────────────────────────────

/**
 * Customer onboarding status.
 *
 * @remarks
 * Sources disagree: `request_for_information` is listed by the API reference but not by the status-definitions guide,
 * which says an open RFI changes `state` (to `update_required`), not `status`. It is kept for
 * compatibility and may never be returned.
 */
export type CustomerStatus =
  | "deactivated"
  | "unfinished"
  | "finished"
  | "verifying"
  | "verified"
  | "rejected"
  | "declined"
  | "request_for_information";

/**
 * Customer-facing onboarding state, derived from `status` plus any open RFI.
 *
 * Mapping (Harbor status-definitions guide): `unfinished` → `not_started`, `finished` → `in_progress`,
 * `verifying` → `pending_review`, `verified` → `verified`, `rejected` or any open RFI → `update_required`,
 * `declined` → `declined`, `deactivated` → `suspended`.
 */
export type CustomerState =
  | "not_started"
  | "in_progress"
  | "pending_review"
  | "verified"
  | "update_required"
  | "declined"
  | "suspended";

export type CustomerType = "individual" | "business";

/** Address object used by KYC-delegated customers (request and response). */
export interface CustomerAddress {
  city: string;
  street: string;
  /**
   * ISO 3166-1 alpha-2 country code.
   *
   * @remarks Sources disagree: the API reference also describes this as alpha-3 in one place; its
   * property description and example use alpha-2.
   */
  country: string;
  postal_code: string;
  /** Optional when `country` has no ISO 3166-2 subdivisions. */
  state_province?: string | null | undefined;
}

/** Fields accepted by `POST /api/v1/customers` for both customer types. */
interface CreateCustomerRequestBase {
  email: string;
  /** ISO 3166-1 alpha-2 code, 2 characters. */
  phone_country_code?: string | null | undefined;
  phone_number?: string | null | undefined;
  /** Visible to your application only. Max 500 characters. */
  description?: string | null | undefined;
  /** Name/reference of the downstream financial institution that compiled the KYC/KYB data. */
  intermediary_fi_reference?: string | null | undefined;
  /** Where to send the customer after they sign the agreement. Must be a valid URL. */
  agreement_redirect_url?: string | null | undefined;
  /**
   * (KYC-delegated only) ISO 3166-1 alpha-2 code. Individual: nationality. Business: incorporation country.
   */
  country?: string | undefined;
  /** (KYC-delegated only) Personal ID / passport number, or company registration / tax ID. */
  identification_number?: string | undefined;
  /** (KYC-delegated only) Residential (individual) or business address. */
  address?: CustomerAddress | undefined;
}

export interface CreateIndividualCustomerRequest extends CreateCustomerRequestBase {
  type: "individual";
  first_name: string;
  middle_name?: string | null | undefined;
  last_name: string;
  /**
   * Date of birth, `YYYY-MM-DD`.
   *
   * @remarks
   * Sources disagree: the Harbor guide lists `birth_date` as required for every individual, while the
   * API reference marks it as a KYC-delegated field. It is optional here; send it for individuals unless
   * you know your application does not need it.
   */
  birth_date?: string | undefined;
}

export interface CreateBusinessCustomerRequest extends CreateCustomerRequestBase {
  type: "business";
  company_name: string;
  /** (KYC-delegated business) Incorporation date, `YYYY-MM-DD`. */
  incorporation_date?: string | undefined;
}

/**
 * Body for `POST /api/v1/customers`. Discriminated on `type`: individuals need `first_name` and
 * `last_name`; businesses need `company_name`. Both need `email`.
 */
export type CreateCustomerRequest =
  | CreateIndividualCustomerRequest
  | CreateBusinessCustomerRequest;

/**
 * A Harbor Customer (individual or business).
 *
 * Fields marked optional are missing from at least one documented response shape (older API
 * reference examples, business customers, or KYC-delegated applications).
 */
export interface Customer {
  uuid: string;
  /** Always `"customer"` when present. */
  object?: "customer";
  status: CustomerStatus;
  /**
   * @remarks Documented in the Harbor guides only.
   */
  state?: CustomerState;
  type: CustomerType;
  /** Individuals only; absent or `null` for business customers. */
  first_name?: string | null;
  middle_name?: string | null;
  /** Individuals only; absent or `null` for business customers. */
  last_name?: string | null;
  /** Businesses only. */
  company_name?: string | null;
  email: string;
  phone_country_code: string | null;
  phone_number: string | null;
  /** `YYYY-MM-DD`. Individuals only; absent or `null` for business customers. */
  birth_date?: string | null;
  is_bank_account_linkable?: boolean;
  is_card_linkable?: boolean;
  /** Omitted when the application is KYC-delegated. */
  has_signed_agreement?: boolean;
  /** Omitted when the application is KYC-delegated. Append `&theme=light|dark|auto` to theme the page. */
  agreement_link?: string;
  /**
   * Hosted identity-verification link.
   *
   * @remarks
   * Sources disagree: named `kyc_link` in the API reference (`null` for business, verified and KYC-delegated customers),
   * but the Harbor guide examples return `verification_link` instead. Read both until the live API is
   * confirmed: `customer.verification_link ?? customer.kyc_link`.
   */
  kyc_link?: string | null;
  /**
   * Hosted KYC/KYB verification link. Omitted when the application is KYC-delegated.
   *
   * @remarks Sources disagree: see {@link Customer.kyc_link} for which name the API returns.
   */
  verification_link?: string | null;
  /** Link for answering an open request for information (RFI); `null` when none is open. */
  rfi_link?: string | null;
  intermediary_fi_reference?: string | null;
  description: string | null;
  /** (KYC-delegated only) ISO 3166-1 alpha-2 country code. */
  country?: string;
  /** (KYC-delegated only) */
  identification_number?: string;
  /** (KYC-delegated only) */
  address?: CustomerAddress;
  created_at: string;
  updated_at: string;
}

export interface CustomerResponse {
  data: Customer;
}

/** Query parameters for `GET /api/v1/customers`. Undefined values are not sent. */
export interface ListCustomersParams {
  type?: CustomerType | undefined;
  status?: CustomerStatus | undefined;
  /**
   * Partial, case-insensitive match.
   * @remarks Documented in the API reference only.
   */
  email?: string | undefined;
  /**
   * Customers created on or after this date (`YYYY-MM-DD`).
   * @remarks Documented in the API reference only.
   */
  created_from?: string | undefined;
  /**
   * Customers created on or before this date (`YYYY-MM-DD`).
   * @remarks Documented in the API reference only.
   */
  created_to?: string | undefined;
  /** Page number, starting at 1. Page size is set by the server. */
  page?: number | undefined;
}

/** Response of `DELETE /api/v1/customers/{uuid}`. */
export interface DeleteCustomerResponse {
  message: string;
  data: null;
}

/** Body of `POST /api/v1/customers/{uuid}/agreement_link`. */
export interface CustomerAgreementLinkRequest {
  /** Where to send the customer after they accept the agreement. Must be a valid URL. */
  redirect_url?: string | undefined;
}

export interface CustomerAgreementLinkResponse {
  data: {
    /** A new link on every call. Append `&theme=light|dark|auto` to theme the page. */
    agreement_link: string;
  };
}

// ─── Bank Account Types ───────────────────────────────────────────────────────

export interface BankWidgetRequest {
  redirect_url: {
    success: string;
    failed: string;
  };
}

export interface BankWidgetResponse {
  data: {
    widget_url: string;
  };
}

export interface LinkedBankAccount {
  id: string;
  name: string;
  type: "CHECKING" | "SAVINGS";
  connection: {
    institution_name: string;
    status: "CONNECTED" | "DISCONNECTED" | "PENDING";
    is_syncing: boolean;
    last_synced_at: string;
  };
}

export interface LinkedBankAccountsResponse {
  data: LinkedBankAccount[];
}

// ─── Card Types ───────────────────────────────────────────────────────────────

export type CardStatus =
  | "pending"
  | "active"
  | "expired"
  | "disabled"
  | "restricted";

export interface CustomerCard {
  uuid: string;
  object: "customer_card";
  customer_uuid: string;
  status: CardStatus;
  last4_digits: string | null;
  card_company: string | null;
  pull_enabled: boolean;
  push_enabled: boolean;
  first_name: string | null;
  last_name: string | null;
  country_code: string | null;
  issuer_country_code: string | null;
  enabled: boolean;
  restricted: boolean;
  url: string | null;
  created_at: string;
  updated_at: string;
}

export interface BindCardRequest {
  redirect_url: {
    success: string;
    failed: string;
  };
}

// ─── Wallet Types ─────────────────────────────────────────────────────────────

export type Chain =
  | "ethereum"
  | "arbitrum"
  | "polygon"
  | "avalanche"
  | "optimism"
  | "stellar"
  | "solana";

export interface CreateWalletRequest {
  chain: Chain;
  description?: string | undefined;
  application_reference_id?: string | undefined;
  meta_data?: Record<string, unknown> | undefined;
}

/**
 * Body of `PATCH /api/v1/wallets/{uuid}`. Harbor clears a field you leave out (or set to `undefined`) to `null`, so
 * send both every time.
 */
export interface UpdateWalletRequest {
  application_reference_id?: string | null | undefined;
  description?: string | null | undefined;
  /** @deprecated Not sent. Harbor accepts `meta_data` only when the wallet is created. Will be removed in 2.0.0. */
  meta_data?: Record<string, unknown> | undefined;
}

/** Query params of `GET /api/v1/wallets`. */
export interface ListWalletsParams {
  /** Page number, starting at 1. */
  page?: number | string | undefined;
  per_page?: number | string | undefined;
}

export interface Wallet {
  uuid: string;
  chain: string;
  address: string;
  memo: string | null;
  description: string | null;
  application_reference_id: string | null;
  meta_data: Record<string, unknown> | null;
  created_at: string;
}

export interface WalletBalance {
  asset: string;
  total_amount: string;
}

export interface WalletRecord {
  id: string;
  type: "deposit" | "withdrawal";
  amount: string;
  token_symbol: string;
  from_address: string;
  to_address: string;
  tx_hash: string;
  chain: string;
  created_at: string;
}

// ─── Quote Types ──────────────────────────────────────────────────────────────

/** Open union: Harbor can add payment methods, so handle values that are not listed here. */
export type PaymentMethod =
  | "ON_CHAIN"
  | "WIRE"
  | "DOMESTIC_WIRE"
  | "ACH_PULL"
  | "DEBIT_CARD"
  | "RTP"
  | "SPEI"
  | (string & {});

/**
 * Body for `POST /api/v2/transfers/quotes`. Set either `source.amount` or `destination.amount`: sending both is
 * rejected with `422`.
 */
export interface QuoteRequest {
  source: {
    /**
     * Harbor requires it. For an off-ramp this is the sending customer's registered country: with `on_behalf_of`,
     * creating a transfer from the quote is rejected when the two do not match.
     */
    country?: string;
    /**
     * Chain of a stablecoin source. Not needed when `funding` is `"balance"`.
     *
     * @remarks Sources disagree: the API reference marks it as required for every quote; the Harbor guides ask for it
     * only when the asset is a stablecoin.
     */
    chain?: string;
    asset: string;
    /** Sent as a JSON number. Round it to the asset's precision before passing it. */
    amount?: number;
    /** Harbor requires it. */
    type?: "individual" | "business";
    /** Where the funds come from. Default `"wallet"`. `"balance"` needs `asset: "USDC"`. */
    funding?: "wallet" | "balance" | null | undefined;
    /** Off-ramp only. */
    payment_instrument?:
      | {
          /** Sending wallet. A blocked wallet is rejected with `422` (code `3113`). */
          address?: string | null | undefined;
        }
      | undefined;
  };
  destination: {
    /**
     * Country of a fiat payout.
     *
     * @remarks Sources disagree: the API reference marks it as required for every quote; the Harbor guides accept
     * `chain` instead for a stablecoin.
     */
    country?: string;
    /**
     * Chain of a stablecoin destination.
     *
     * @remarks Documented in the Harbor guides only.
     */
    chain?: string;
    asset: string;
    /** Sent as a JSON number. Round it to the asset's precision before passing it. */
    amount?: number;
    /** Harbor requires it. */
    type?: "individual" | "business";
  };
  /**
   * Your commission: a percentage, a fixed amount, or both.
   *
   * @remarks Sources disagree: the Harbor guides type both values as strings, the API reference as numbers.
   */
  commission?: {
    /** 0 to 100, so `1.05` means 1.05%. Sent as a JSON number. */
    percentage?: number;
    /** Fixed fee, 0 or more. Sent as a JSON number. Round it to the asset's precision before passing it. */
    amount?: number;
  };
  /**
   * Customer uuid (`cus_...`). Limits the quotes to that customer's payment methods and adds `customer_limits` to each
   * quote. Required when `extensions.product_tag` is `"payment_intent"`.
   */
  on_behalf_of?: string | null | undefined;
  /** Who pays the gas fee. Default `"wallet_owner"`. */
  gas_fee_payer?: "owlpay" | "wallet_owner" | undefined;
  /** Gasless off-ramp only. */
  gas_fee_pricing?: "dynamic" | null | undefined;
  extensions?:
    | {
        product_tag: "payment_intent";
        payment_intent_id: string;
      }
    | null
    | undefined;
}

export interface QuoteFee {
  /** Open union: Harbor can add fee types. `BLOCKCHAIN_NETWORK_FEE` appears on on-chain quotes. */
  type:
    | "HARBOR_FEE"
    | "COMMISSION_FEE"
    | "BLOCKCHAIN_NETWORK_FEE"
    | (string & {});
  amount: string;
  currency: string;
  charge_from: string;
  payer: string;
  /** @remarks Documented in the Harbor guides only. */
  label?: string;
  /**
   * Whether the fee is taken out of the transferred amount.
   *
   * @remarks Documented in the Harbor guides only.
   */
  is_deducted_from_amount?: boolean;
}

/**
 * Transfer limits of the customer in `on_behalf_of`, as decimal strings.
 *
 * A `*_limit` of `0` means no limit. It can be formatted as `"0"` or `"0.00"`, so compare it as a number. Check the
 * `*_limit` before you read the matching `*_remaining`.
 */
export interface CustomerLimits {
  per_transaction_limit: string;
  daily_limit: string;
  weekly_limit: string;
  monthly_limit: string;
  daily_spent: string;
  daily_remaining: string;
  weekly_spent: string;
  weekly_remaining: string;
  monthly_spent: string;
  monthly_remaining: string;
  current_remaining: string;
}

export interface QuoteItem {
  id: string;
  routing_key?: string;
  payment_method: PaymentMethod;
  /** Display name of `payment_method`. */
  payment_method_label?: string;
  chain: string | null;
  source_country: string | null;
  destination_country: string | null;
  source_amount: string;
  source_currency: string;
  destination_amount: string;
  destination_currency: string;
  destination_chain: string | null;
  exchange_rate: string;
  exchange_pair: string;
  crypto_settlement_time_min: number | null;
  crypto_settlement_time_max: number | null;
  crypto_settlement_time_unit: "MINUTES" | null;
  fiat_settlement_time_min: number | null;
  fiat_settlement_time_max: number | null;
  fiat_settlement_time_unit: "DAYS" | null;
  source_type: "individual" | "business" | null;
  destination_type: "individual" | "business" | null;
  quote_expire_date: string;
  crypto_funds_settlement_expire_date: string | null;
  fees: QuoteFee[];
  /** Only present when the quote request had `on_behalf_of`. A `*_limit` of `0` means no limit. */
  customer_limits?: CustomerLimits;
  created_at: string;
  updated_at: string;
}

/** One quote per available payment method. */
export interface QuoteResponse {
  data: QuoteItem[];
}

/** A JSON Schema (Draft 2020-12) node. Keywords that are not listed here are typed `unknown`. */
export interface JsonSchema {
  type?: string | string[];
  title?: string;
  description?: string;
  $comment?: string;
  /** Schemas of the allowed fields, by field name. */
  properties?: Record<string, JsonSchema>;
  /** Names of the fields that must be sent. */
  required?: string[];
  enum?: unknown[];
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  [keyword: string]: unknown;
}

/**
 * Response of `GET /api/v2/transfers/quotes/{id}/requirements`: the JSON Schema that the `transfers.create` body must
 * match for this quote. It is the schema itself, without a `data` envelope.
 */
export interface QuoteRequirements extends JsonSchema {
  $schema?: string;
  /** Name of the route, such as `HK_WIRE`. */
  title?: string;
  /** JSON string with `bank_title` and `mapping_version`. */
  $comment?: string;
}

// ─── Transfer Types ───────────────────────────────────────────────────────────

export type TransferStatus =
  | "pending_customer_transfer_start"
  | "pending_customer_transfer_complete"
  | "pending_external"
  | "pending_harbor"
  | "on_hold"
  | "request_for_information"
  | "pending_customer"
  | "completed"
  | "refunded"
  | "expired"
  | "cancelled"
  | "reject"
  | "error";

export type TransferPurpose =
  | "TRANSFER_TO_OWN_ACCOUNT"
  | "FAMILY_MAINTENANCE"
  | "EDUCATION"
  | "MEDICAL_TREATMENT"
  | "HOTEL"
  | "TRAVEL"
  | "REPAYMENT_OF_LOANS"
  | "TAX_PAYMENT"
  | "PURCHASE_PROPERTY"
  | "PROPERTY_RENTAL"
  | "INSURANCE_PREMIUM"
  | "PRODUCT_INDEMNITY_INSURANCE"
  | "INSURANCE_CLAIMS"
  | "MUTUAL_FUND_INVESTMENT"
  | "INVESTMENT_SHARES"
  | "DONATIONS"
  | "SALARY"
  | "INFO_SERVICE"
  | "ADVERTISING"
  | "ROYALTY_FEES"
  | "BROKER_FEES"
  | "ADVISOR_FEES"
  | "REPRESENTATIVE_EXPENSES"
  | "CONSTRUCTION"
  | "TRANSPORTATION"
  | "EXPORTED_GOODS"
  | "DELIVERY_FEES"
  | "GENERAL_GOODS_OFFLINE";

export interface TransferFee {
  type: "HARBOR_FEE" | "COMMISSION_FEE";
  amount: string;
  currency: string;
}

export interface TransferReceipt {
  initial_asset: string;
  initial_amount: string;
  commission_fee: string;
  harbor_fee: string;
  final_asset: string;
  final_amount: string;
  exchange_rate: string;
  transaction_hash: string | null;
}

export interface PayoutInstrument {
  bank_name?: string;
  account_holder_name?: string;
  account_number?: string;
  swift_code?: string;
  [key: string]: unknown;
}

export interface PaymentInstrument {
  address?: string;
  /**
   * Send either `address` or `wallet_uuid`, as listed by `quotes.getRequirements()`.
   *
   * @remarks Documented in the Harbor guides only.
   */
  wallet_uuid?: string | null | undefined;
  [key: string]: unknown;
}

export interface BeneficiaryInfo {
  beneficiary_name: string;
  beneficiary_dob: string;
  beneficiary_id_doc_number: string;
  beneficiary_address: {
    street: string;
    city: string;
    state_province?: string;
    postal_code?: string;
    country: string;
  };
}

export interface OnRampWireInstructions {
  account_number: string;
  routing_number: string;
  bank_name: string;
  bank_address: string;
  account_holder_name: string;
  narrative: string;
}

export interface OnChainInstructions {
  instruction_chain: string;
  instruction_address: string;
  instruction_memo: string | null;
}

export interface Transfer {
  uuid: string;
  object: "transfer";
  status: TransferStatus;
  type: "on-ramp" | "off-ramp" | "swap";
  settlement_strategy?: string;
  source_received?: boolean;
  on_behalf_of: string;
  source: {
    asset: string;
    amount: string;
    chain?: string;
  };
  destination: {
    asset: string;
    amount: string;
    chain?: string;
    country?: string;
    payout_instrument?: PayoutInstrument;
    beneficiary_info?: BeneficiaryInfo;
    is_self_transfer?: boolean;
    transfer_purpose?: TransferPurpose;
  };
  application_transfer_uuid: string;
  transfer_instructions:
    | OnRampWireInstructions
    | OnChainInstructions
    | Record<string, unknown>;
  rfi_link?: string;
  commission: { percentage: string; amount: string };
  fees: TransferFee[];
  receipt: TransferReceipt;
  meta_data: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface TransferResponse {
  data: Transfer;
}

// ─── Webhook Types ────────────────────────────────────────────────────────────

export type WebhookEventType =
  | "*"
  | "customer.kyc.verifying"
  | "customer.kyc.verified"
  | "customer.kyc.revoked"
  | "customer.kyc.rejected"
  | "customer.kyc.declined"
  | "transfer.status.completed"
  | "transfer.status.expired"
  | "transfer.status.on_hold"
  | "transfer.status.pending_harbor"
  | "transfer.status.rejected"
  | "wallet.balance.updated";

export interface WebhookSubscription {
  uuid: string;
  name: string;
  endpoint: string;
  enabled: boolean;
  notification_types: string[];
  restricted: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateSubscriptionRequest {
  name?: string | undefined;
  endpoint: string;
  notification_types: WebhookEventType[];
}

// ─── Faucet Types ─────────────────────────────────────────────────────────────

export type FaucetCurrency = "USDC" | "USDT";

/** Body of `faucet.claim`. */
export interface ClaimFaucetRequest {
  /** `USDT` is only available on `ethereum`. */
  currency: FaucetCurrency;
  /** `ethereum`, `polygon`, `arbitrum`, `avalanche`, `optimism`, `base`, `solana` or `stellar` (all testnets). */
  chain: string;
  address: string;
  /** Decimal string from `0.01` to `500.00`, with at most 2 decimals. */
  amount: string;
  /** Memo, only for a shared or custodial address that needs one. */
  address_tag?: string | undefined;
}

/** Response of `faucet.claim`. Harbor sends these fields at the top level, without `data`. */
export interface ClaimFaucetResponse {
  chain: string;
  currency: FaucetCurrency;
  address: string;
  amount: string;
  daily_used: string;
  daily_remaining: string;
  daily_limit: string;
  /** Tracks the payout. On EVM chains it is the transaction hash. */
  reference_id: string;
}

/** Body of the deprecated `faucet.claimUsdc`. */
export interface FaucetRequest {
  chain: string;
  address: string;
  amount: string;
  /** Memo, only for a shared or custodial address that needs one. */
  address_tag?: string | undefined;
}

/** Response of the deprecated `faucet.claimUsdc`. Harbor sends these fields at the top level, without `data`. */
export interface FaucetResponse {
  chain: string;
  address: string;
  amount: string;
  daily_used: string;
  daily_remaining: string;
  daily_limit: string;
  circle_payout_id: string;
}

// ─── Transfer Request ─────────────────────────────────────────────────────────

/** Beneficiary details sent in {@link CreateTransferRequest}. */
export interface CreateTransferBeneficiaryInfo
  extends Omit<BeneficiaryInfo, "beneficiary_address"> {
  beneficiary_address: Omit<BeneficiaryInfo["beneficiary_address"], "city"> & {
    /** Not required on every route: check `quotes.getRequirements()`. */
    city?: string;
  };
}

/**
 * Body for `POST /api/v2/transfers`. The fields to send depend on the quote: read them from
 * `quotes.getRequirements()`. Fields that the quote does not list are rejected with `422` (code `2005`).
 */
export interface CreateTransferRequest {
  quote_id: string;
  on_behalf_of: string;
  application_transfer_uuid: string;
  source?: {
    payment_instrument?: PaymentInstrument;
  };
  /** Harbor requires it. */
  destination?: {
    payout_instrument?: PayoutInstrument;
    beneficiary_info?: CreateTransferBeneficiaryInfo;
    is_self_transfer?: boolean;
    transfer_purpose?: TransferPurpose;
    /** Type of the wallet that receives an on-ramp. */
    beneficiary_receiving_wallet_type?: string | undefined;
    /** Institution that holds the wallet that receives an on-ramp. */
    beneficiary_institution_name?: string | undefined;
    /**
     * Optional payment reference for the payout, such as an invoice number. Not an identifier: never derive
     * `application_transfer_uuid` from it.
     *
     * Send only if `quotes.getRequirements()` lists `destination.properties.payment_reference` for this quote, and
     * check the length and pattern there: they vary per route. Unlisted fields are rejected with `422` (code `2005`).
     *
     * @remarks Documented in the Harbor guides only.
     */
    payment_reference?: string;
  };
  recipient_id?: string | undefined;
  compliance_document_ids?: string[] | undefined;
  /**
   * Off-ramp and swap only. Blockchain address that pre-fills the refund address if the transfer fails later. It never
   * triggers a refund by itself.
   */
  refund_address?: string | undefined;
  /** Where to send the customer after they bind a debit card for the payout. */
  card_binding?:
    | {
        success_url: string;
        failure_url: string;
      }
    | undefined;
  meta_data?: Record<string, unknown> | undefined;
}

/** Query parameters for `GET /api/v2/transfers`. Undefined values are not sent. The page size is fixed. */
export interface ListTransfersParams {
  /**
   * @remarks Sources disagree: the API reference filter does not list every status that the Harbor guides define (such
   * as `pending_external`).
   */
  status?: TransferStatus | undefined;
  type?: "on-ramp" | "off-ramp" | "swap" | undefined;
  /** Transfers created on or after this date (`YYYY-MM-DD`). */
  created_from?: string | undefined;
  /** Transfers created on or before this date (`YYYY-MM-DD`). */
  created_to?: string | undefined;
  /**
   * Exact match. Use it after a timeout to check whether a create was accepted: an empty list means no such transfer.
   */
  application_transfer_uuid?: string | undefined;
  /** Customer uuid (`cus_...`). A customer that is not yours returns an empty list. */
  on_behalf_of?: string | undefined;
  /** Page number, starting at 1. */
  page?: number | undefined;
}

// ─── Withdrawal Settings ──────────────────────────────────────────────────────

export interface WithdrawalSetting {
  source_currency: string;
  destination_country: string;
  destination_currency: string;
  source_type: "individual" | "business";
  destination_type: "individual" | "business";
  source_amount: {
    currency: string;
    min: number;
    max: number;
  };
  destination_amount: {
    currency: string;
    min: number;
    max: number;
  };
}

// ─── Commission Types ─────────────────────────────────────────────────────────

/**
 * Commission input, usable as `QuoteRequest.commission`. Responses return commissions as decimal strings instead.
 *
 * @remarks Sources disagree: the Harbor guides type both values as strings, the API reference as numbers.
 */
export interface CommissionConfig {
  /** 0 to 100, so `1.05` means 1.05%. Sent as a JSON number. */
  percentage: number;
  /** Fixed fee, 0 or more. Sent as a JSON number. Round it to the asset's precision before passing it. */
  amount: number;
}

// ─── Pagination ───────────────────────────────────────────────────────────────

/** Top-level `links` of a page-numbered list response. */
export interface PageLinks {
  first: string | null;
  /** Absent with "simple" pagination (no total count). */
  last?: string | null;
  prev: string | null;
  /** URL of the next page; `null` on the last page. */
  next: string | null;
}

/** One entry of `meta.links` (pager buttons). */
export interface PageMetaLink {
  url: string | null;
  label: string;
  active: boolean;
}

/** `meta` of a page-numbered list response. Page size is set by the server: read `per_page`. */
export interface PageMeta {
  current_page: number;
  /** `null` on an empty page. */
  from: number | null;
  /** `null` on an empty page. */
  to: number | null;
  per_page: number;
  path?: string;
  /** Absent with "simple" pagination. */
  last_page?: number | null;
  /** Absent with "simple" pagination. */
  total?: number | null;
  links?: PageMetaLink[];
}

/**
 * One page of a page-numbered list endpoint (`?page=N`). Covers both full pagination
 * (`meta.last_page`, `meta.total`, `links.last`) and "simple" pagination (those omitted).
 */
export interface Paginated<T> {
  data: T[];
  links: PageLinks;
  meta: PageMeta;
}

/**
 * Older, looser page type. Prefer {@link Paginated}, which always has `links` and `meta` and is assignable to this.
 */
export interface PaginatedResponse<T> {
  data: T[];
  links?: {
    first: string | null;
    last?: string | null;
    prev: string | null;
    next: string | null;
  };
  meta?: {
    current_page: number;
    per_page: number;
    from: number | null;
    to: number | null;
    path?: string;
    last_page?: number | null;
    total?: number | null;
    links?: PageMetaLink[];
  };
}
