import type {
  BusinessOnboardingResponse,
  StartBusinessOnboardingRequest,
  UpdateBusinessOnboardingRequest,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';

/** Verification of business customers (KYB). For individuals, use `individualOnboarding`. */
export class BusinessOnboardingService {
  constructor(private client: OwlPayClient) {}

  /**
   * Submit the company, its people and its documents. Harbor reviews them later: follow the `status` with
   * {@link BusinessOnboardingService.get} or the `customer_onboarding.*` webhooks.
   *
   * The customer must accept the agreement first. Until then this throws an `OwlPayAPIError` with code `2103`.
   *
   * Files are sent as base64 in the JSON body, at most 50 MB for the whole request. Raise `timeoutMs` for large files.
   */
  start(
    customerUuid: string,
    req: StartBusinessOnboardingRequest,
    idempotencyKey?: string,
  ): Promise<BusinessOnboardingResponse> {
    return this.client.post<BusinessOnboardingResponse>(
      this.path(customerUuid),
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /** Get the latest onboarding. While `status` is `action_required`, `pending_requirements` lists what is missing. */
  get(customerUuid: string): Promise<BusinessOnboardingResponse> {
    return this.client.get<BusinessOnboardingResponse>(this.path(customerUuid));
  }

  /**
   * Correct the onboarding and resend it for review. Only possible while `status` is `action_required`.
   *
   * **Warning:** each section you send (`company`, `associated_persons`, `company_files`) replaces the stored one
   * completely. To change one person, send every person. Send all three sections to be safe, see the remark.
   *
   * @remarks Sources disagree: the API reference keeps the sections you leave out; the Harbor guide says that the update
   * replaces the whole request.
   * @example
   * await sdk.businessOnboarding.update(customerUuid, { company, associated_persons, company_files });
   */
  update(
    customerUuid: string,
    req: UpdateBusinessOnboardingRequest,
    idempotencyKey?: string,
  ): Promise<BusinessOnboardingResponse> {
    return this.client.patch<BusinessOnboardingResponse>(
      this.path(customerUuid),
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  private path(customerUuid: string): string {
    return `/api/v1/customers/${encodeURIComponent(customerUuid)}/onboarding`;
  }
}
