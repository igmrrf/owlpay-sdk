import type {
  IndividualOnboardingRequest,
  IndividualOnboardingResponse,
  UpgradeIndividualOnboardingRequest,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';

/** Verification of individual customers in levels (graded KYC). For businesses, use `businessOnboarding`. */
export class IndividualOnboardingService {
  constructor(private client: OwlPayClient) {}

  /**
   * Submit an individual for level 1 (US residents only) or level 2. Harbor reviews it later: follow the `status` with
   * {@link IndividualOnboardingService.get} or the `customer_onboarding.*` webhooks.
   *
   * The customer must accept the agreement first. Until then this throws an `OwlPayAPIError` with code `2103`.
   * @example
   * await sdk.individualOnboarding.start(customerUuid, {
   *   kyc_level: 1,
   *   nationality: 'US',
   *   residence: { country: 'US', state: 'WA' },
   * });
   */
  start(
    customerUuid: string,
    req: IndividualOnboardingRequest,
    idempotencyKey?: string,
  ): Promise<IndividualOnboardingResponse> {
    return this.client.post<IndividualOnboardingResponse>(
      this.path(customerUuid),
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /**
   * Get the approved level, the next level and what is still missing.
   *
   * Throws an `OwlPayAPIError` with code `2001` when the customer has no onboarding yet, and with code `2309` when the
   * customer was onboarded outside the level system, for example with the hosted form.
   */
  get(customerUuid: string): Promise<IndividualOnboardingResponse> {
    return this.client.get<IndividualOnboardingResponse>(this.path(customerUuid));
  }

  /**
   * Correct a submission and resend it, while `status` is `action_required` or after a correctable rejection.
   *
   * **Warning:** this replaces the previous submission completely. Send every field again, not only the corrected one.
   * To correct a failed upgrade to level 2, send the full level 2 request.
   */
  resubmit(
    customerUuid: string,
    req: IndividualOnboardingRequest,
    idempotencyKey?: string,
  ): Promise<IndividualOnboardingResponse> {
    return this.client.patch<IndividualOnboardingResponse>(
      this.path(customerUuid),
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /**
   * Apply for the next level, shown in `next_level`. From level 1, send the level 2 information. From level 2, send a
   * `reason`.
   *
   * Transfers are blocked while level 2 is reviewed. They continue at level 2 while level 3 is reviewed. Harbor refuses
   * a second level 3 request within 7 days with code `2313`.
   *
   * @remarks Sources disagree: the API reference documents no request body; the Harbor guide requires one.
   * @example
   * await sdk.individualOnboarding.upgrade(customerUuid, { reason: 'Higher monthly limit for contractor payouts.' });
   */
  upgrade(
    customerUuid: string,
    req: UpgradeIndividualOnboardingRequest,
    idempotencyKey?: string,
  ): Promise<IndividualOnboardingResponse> {
    return this.client.post<IndividualOnboardingResponse>(
      `${this.path(customerUuid)}/upgrade`,
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  private path(customerUuid: string): string {
    return `/api/v2/customers/${encodeURIComponent(customerUuid)}/individual/onboarding`;
  }
}
