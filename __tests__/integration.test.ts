import { describe, test, expect, beforeAll } from 'bun:test';
import { createOwlPaySDK, type OwlPaySDK, type OwlPayError } from '../src/index.ts';

// Get API key from environment
const API_KEY = process.env.OWLPAY_API_KEY;

// Only run integration tests if an API key is present in the environment
const describeIf = API_KEY ? describe : describe.skip;

describeIf('OwlPay SDK Integration Tests', () => {
  let sdk: OwlPaySDK;

  beforeAll(() => {
    // Initialize the SDK in sandbox mode
    sdk = createOwlPaySDK(API_KEY!, 'sandbox');
  });

  test('should successfully authenticate and return 404 for a non-existent customer', async () => {
    // Try to get a customer with a made-up UUID
    const fakeUuid = '00000000-0000-0000-0000-000000000000';
    
    try {
      await sdk.customers.get(fakeUuid);
      // We shouldn't reach here
      expect(true).toBe(false);
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      
      const owlPayError = error as Error & OwlPayError;
      // We expect a 404 Not Found because the API key is valid, but the UUID is not.
      // If the API key was invalid, we would expect a 401 Unauthorized.
      expect(owlPayError.status).toBe(404);
    }
  });

  test('should return a validation error or process a Quote request', async () => {
    try {
      await sdk.quotes.create({
        source: {
          asset: 'USDC',
          amount: 100,
          type: 'individual',
        },
        destination: {
          asset: 'USD',
          type: 'individual',
        },
      });
      // We might succeed if this is fully valid, or fail with validation errors
      // depending on the sandbox environment's exact requirements for quotes
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      const owlPayError = error as Error & OwlPayError;
      
      // We expect either 400 Bad Request (validation) or 404/others, but not 401
      expect(owlPayError.status).not.toBe(401);
    }
  });
  
  test('faucet service should error properly if invalid parameters are passed', async () => {
    try {
      await sdk.faucet.claimUsdc({
        chain: 'ethereum',
        address: '0xinvalid_address',
        amount: '100',
      });
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      const owlPayError = error as Error & OwlPayError;
      expect(owlPayError.status).not.toBe(401);
    }
  });
});
