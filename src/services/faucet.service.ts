import type {
  ClaimFaucetRequest,
  ClaimFaucetResponse,
  FaucetRequest,
  FaucetResponse,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';

export class FaucetService {
  constructor(private client: OwlPayClient) {}

  /**
   * Claim testnet USDC or USDT (sandbox only; throws in production). The response has no `data` wrapper.
   *
   * Limits:
   * - `amount` is `0.01` to `500.00` per claim, with at most 2 decimals.
   * - Each application gets 500 per chain and currency per day, reset at midnight UTC. A failed payout is not
   *   counted. Going over throws an `OwlPayAPIError` with code `7001`; the quota is in `body.details`.
   * - USDT is only available on `ethereum`.
   *
   * @remarks Sources disagree: USDT on another chain fails with code `2005` according to the faucet guide and with
   * `7005` according to the error code table. Handle both.
   * @example
   * const { reference_id, daily_remaining } = await sdk.faucet.claim({
   *   currency: 'USDC', chain: 'ethereum', address: '0x...', amount: '100.00',
   * });
   */
  claim(req: ClaimFaucetRequest, idempotencyKey?: string): Promise<ClaimFaucetResponse> {
    if (this.client.environment === 'production') {
      throw new Error('claim is only available in the sandbox environment');
    }
    return this.client.post<ClaimFaucetResponse>(
      '/api/v1/applications/faucet',
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /**
   * Claim testnet USDC through the older endpoint (sandbox only; throws in production). The response has no `data`
   * wrapper.
   * @deprecated Use {@link FaucetService.claim} with `currency: 'USDC'`. It returns `reference_id` instead of
   * `circle_payout_id`.
   */
  claimUsdc(req: FaucetRequest, idempotencyKey?: string): Promise<FaucetResponse> {
    if (this.client.environment === 'production') {
      throw new Error('claimUsdc is only available in the sandbox environment');
    }
    return this.client.post<FaucetResponse>(
      '/api/v1/applications/faucet/usdc',
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }
}
