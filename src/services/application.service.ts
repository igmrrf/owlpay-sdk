import type { ApplicationInfo } from '../types.ts';
import type { OwlPayClient } from '../client.ts';

export class ApplicationService {
  constructor(private client: OwlPayClient) {}

  /** Get the application that the API key belongs to. */
  getInfo(): Promise<{ data: ApplicationInfo }> {
    return this.client.get<{ data: ApplicationInfo }>('/api/v1/applications/info');
  }
}
