export * from './types.ts';
export {
  OwlPayError,
  OwlPayAPIError,
  OwlPayRateLimitError,
  OwlPayTimeoutError,
  OwlPayNetworkError,
  OwlPayWebhookError,
} from './errors.ts';
export type { WebhookErrorReason } from './errors.ts';
export { OwlPayClient } from './client.ts';
export type { OwlPayClientOptions } from './client.ts';
export type { FileInput } from './file-input.ts';
export { paginate, collectAll, toQueryParams } from './pagination.ts';
export type { QueryValue } from './pagination.ts';
export {
  verifyWebhookSignature,
  parseWebhookEvent,
  isWebhookEvent,
  isCustomerEvent,
  isTransferEvent,
} from './verify-webhook.ts';
export type { VerifyWebhookOptions } from './verify-webhook.ts';
export { CustomersService } from './services/customers.service.ts';
export { DocumentsService } from './services/documents.service.ts';
export { BusinessOnboardingService } from './services/business-onboarding.service.ts';
export { IndividualOnboardingService } from './services/individual-onboarding.service.ts';
export { BankAccountsService } from './services/bank-accounts.service.ts';
export { CardsService } from './services/cards.service.ts';
export { WalletsService } from './services/wallets.service.ts';
export { QuotesService } from './services/quotes.service.ts';
export { TransfersService } from './services/transfers.service.ts';
export { WebhooksService } from './services/webhooks.service.ts';
export { FaucetService } from './services/faucet.service.ts';
export { LookupsService } from './services/lookups.service.ts';
export { RecipientsService } from './services/recipients.service.ts';
export { ApplicationService } from './services/application.service.ts';
export { DepositAccountsService } from './services/deposit-accounts.service.ts';
export { BalanceAccountsService } from './services/balance-accounts.service.ts';
export { paginateCursor } from './pagination.ts';
export type { CursorPage } from './pagination.ts';

import { OwlPayClient } from './client.ts';
import type { OwlPayClientOptions } from './client.ts';
import { CustomersService } from './services/customers.service.ts';
import { DocumentsService } from './services/documents.service.ts';
import { BusinessOnboardingService } from './services/business-onboarding.service.ts';
import { IndividualOnboardingService } from './services/individual-onboarding.service.ts';
import { BankAccountsService } from './services/bank-accounts.service.ts';
import { CardsService } from './services/cards.service.ts';
import { WalletsService } from './services/wallets.service.ts';
import { QuotesService } from './services/quotes.service.ts';
import { TransfersService } from './services/transfers.service.ts';
import { WebhooksService } from './services/webhooks.service.ts';
import { FaucetService } from './services/faucet.service.ts';
import { LookupsService } from './services/lookups.service.ts';
import { RecipientsService } from './services/recipients.service.ts';
import { ApplicationService } from './services/application.service.ts';
import { DepositAccountsService } from './services/deposit-accounts.service.ts';
import { BalanceAccountsService } from './services/balance-accounts.service.ts';

export interface OwlPaySDK {
  customers: CustomersService;
  documents: DocumentsService;
  businessOnboarding: BusinessOnboardingService;
  individualOnboarding: IndividualOnboardingService;
  bankAccounts: BankAccountsService;
  cards: CardsService;
  wallets: WalletsService;
  quotes: QuotesService;
  transfers: TransfersService;
  webhooks: WebhooksService;
  faucet: FaucetService;
  lookups: LookupsService;
  recipients: RecipientsService;
  application: ApplicationService;
  depositAccounts: DepositAccountsService;
  balanceAccounts: BalanceAccountsService;
}

/**
 * Create a fully configured OwlPay SDK instance.
 * @param apiKey - Your OwlPay API key. Store in an environment variable; never hard-code.
 * @param environment - `'sandbox'` (default) or `'production'`
 * @param options - Timeout and retry settings
 * @example
 * const sdk = createOwlPaySDK(process.env.OWLPAY_API_KEY!, 'production');
 * @example
 * const sdk = createOwlPaySDK(process.env.OWLPAY_API_KEY!, 'production', { timeoutMs: 10_000, maxRetries: 1 });
 */
export function createOwlPaySDK(
  apiKey: string,
  environment: 'sandbox' | 'production' = 'sandbox',
  options?: OwlPayClientOptions,
): OwlPaySDK {
  const client = new OwlPayClient(apiKey, environment, options);
  return {
    customers: new CustomersService(client),
    documents: new DocumentsService(client),
    businessOnboarding: new BusinessOnboardingService(client),
    individualOnboarding: new IndividualOnboardingService(client),
    bankAccounts: new BankAccountsService(client),
    cards: new CardsService(client),
    wallets: new WalletsService(client),
    quotes: new QuotesService(client),
    transfers: new TransfersService(client),
    webhooks: new WebhooksService(client),
    faucet: new FaucetService(client),
    lookups: new LookupsService(client),
    recipients: new RecipientsService(client),
    application: new ApplicationService(client),
    depositAccounts: new DepositAccountsService(client),
    balanceAccounts: new BalanceAccountsService(client),
  };
}
