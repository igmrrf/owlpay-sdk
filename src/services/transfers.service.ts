import type { CreateTransferRequest, TransferResponse, WithdrawalSetting } from '../types.ts';
import type { OwlPayClient } from '../client.ts';

export class TransfersService {
  constructor(private client: OwlPayClient) {}

  /**
   * Create a transfer. `application_transfer_uuid` is sent as the idempotency key, so repeating the same call is safe,
   * also after a timeout or an error with code `2004` (the first request is still being processed).
   *
   * Resending a corrected body under the same `application_transfer_uuid` returns the original response: the new
   * body is ignored. Use a new uuid when you fix a request.
   */
  create(req: CreateTransferRequest): Promise<TransferResponse> {
    return this.client.post<TransferResponse>('/api/v2/transfers', req, {
      idempotencyKey: req.application_transfer_uuid,
    });
  }

  get(uuid: string): Promise<TransferResponse> {
    return this.client.get<TransferResponse>(`/api/v2/transfers/${encodeURIComponent(uuid)}`);
  }

  list(params?: Record<string, string>): Promise<{ data: TransferResponse['data'][] }> {
    return this.client.get<{ data: TransferResponse['data'][] }>('/api/v2/transfers', params);
  }

  getWithdrawalSettings(): Promise<{ data: WithdrawalSetting[] }> {
    return this.client.get<{ data: WithdrawalSetting[] }>(
      '/api/v2/transfers/withdrawal_settings',
    );
  }

  simulatePaid(uuid: string, idempotencyKey?: string): Promise<{ message: string }> {
    if (this.client.environment === 'production') {
      throw new Error('simulatePaid is only available in the sandbox environment');
    }
    return this.client.post<{ message: string }>(
      `/api/v1/transfers/${encodeURIComponent(uuid)}/simulate-paid`,
      undefined,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  simulateCompleted(uuid: string, idempotencyKey?: string): Promise<{ message: string }> {
    if (this.client.environment === 'production') {
      throw new Error('simulateCompleted is only available in the sandbox environment');
    }
    return this.client.post<{ message: string }>(
      `/api/v1/transfers/${encodeURIComponent(uuid)}/simulate-completed`,
      undefined,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }
}
