// Response bodies as documented by Harbor. The type annotations are checked by `tsc --noEmit`.
import type {
  BalanceAccount,
  BalanceAccountCryptoDeposit,
  BalanceAccountDepositAddresses,
  BalanceAccountTransaction,
  CursorPage,
  DepositAccount,
  Paginated,
  SimulatedBalanceAccountPayment,
  SimulatedDepositAccountPayment,
} from '../src/index.ts';

export const createdDepositAccount: { data: DepositAccount } = {
  data: {
    id: "depacc_1234567890",
    object: "customer_deposit_account",
    customer_id: "cus_1234567890",
    source_country: "US",
    status: "provisioning",
    destination: {
      type: "external_address",
      asset: "USDC",
      chain: "ethereum",
      address: "0x1234567890abcdef1234567890abcdef12345678",
      memo: null,
      beneficiary_info: {
        beneficiary_name: "John Doe",
        beneficiary_dob: "1990-01-01",
        beneficiary_id_doc_number: "12345678",
        beneficiary_address: {
          street: "123 4th Ave S",
          city: "Minneapolis",
          state_province: "MN",
          postal_code: "55416",
          country: "US"
        }
      },
      transfer_purpose: "SALARY",
      is_self_transfer: true,
      beneficiary_receiving_wallet_type: "non_custodial",
      beneficiary_institution_name: "Acme Inc."
    },
    deposit_instructions: null,
    commission: {
      percentage: 0.5,
      amount: 25
    },
    application_reference_id: "ref-0001",
    created_at: "2026-06-10T00:00:00+00:00",
    updated_at: "2026-06-10T00:00:00+00:00"
  }
};

export const activeDepositAccount: { data: DepositAccount } = {
  data: {
    id: "depacc_1234567890",
    object: "customer_deposit_account",
    customer_id: "cus_1234567890",
    source_country: "US",
    status: "active",
    destination: {
      type: "external_address",
      asset: "USDC",
      chain: "ethereum",
      address: "0x1234567890abcdef1234567890abcdef12345678",
      memo: null,
      beneficiary_info: {
        beneficiary_name: "John Doe",
        beneficiary_dob: "1990-01-01",
        beneficiary_id_doc_number: "12345678",
        beneficiary_address: {
          street: "123 4th Ave S",
          city: "Minneapolis",
          state_province: "MN",
          postal_code: "55416",
          country: "US"
        }
      },
      transfer_purpose: "SALARY",
      is_self_transfer: true,
      beneficiary_receiving_wallet_type: "non_custodial",
      beneficiary_institution_name: "Acme Inc."
    },
    deposit_instructions: {
      account_number: "9801234567",
      routing_number: "021214891",
      bank_name: "Cross River Bank",
      bank_country: "US",
      bank_address: "2115 Linwood Avenue, Fort Lee, NJ 07024",
      account_holder_name: "OwlTing Inc."
    },
    commission: {
      percentage: 0.5,
      amount: 25
    },
    application_reference_id: "ref-0001",
    created_at: "2026-06-10T00:00:00+00:00",
    updated_at: "2026-06-10T00:00:00+00:00"
  }
};

export const depositAccountPage: Paginated<DepositAccount> = {
  data: [
    {
      id: "depacc_1234567890",
      object: "customer_deposit_account",
      customer_id: "cus_1234567890",
      source_country: "US",
      status: "active",
      destination: {
        type: "external_address",
        asset: "USDC",
        chain: "ethereum",
        address: "0x1234567890abcdef1234567890abcdef12345678",
        memo: null,
        beneficiary_info: {
          beneficiary_name: "John Doe",
          beneficiary_dob: "1990-01-01",
          beneficiary_id_doc_number: "12345678",
          beneficiary_address: {
            street: "123 4th Ave S",
            city: "Minneapolis",
            state_province: "MN",
            postal_code: "55416",
            country: "US"
          }
        },
        transfer_purpose: "SALARY",
        is_self_transfer: true,
        beneficiary_receiving_wallet_type: "non_custodial",
        beneficiary_institution_name: "Acme Inc."
      },
      deposit_instructions: {
        account_number: "9801234567",
        routing_number: "021214891",
        bank_name: "Cross River Bank",
        bank_country: "US",
        bank_address: "2115 Linwood Avenue, Fort Lee, NJ 07024",
        account_holder_name: "OwlTing Inc."
      },
      commission: {
        percentage: 0.5,
        amount: 25
      },
      application_reference_id: "ref-0001",
      created_at: "2026-06-10T00:00:00+00:00",
      updated_at: "2026-06-10T00:00:00+00:00"
    }
  ],
  links: {
    first: null,
    last: null,
    prev: null,
    next: null
  },
  meta: {
    current_page: 1,
    from: 1,
    path: "/",
    per_page: 15,
    to: 1,
    total: 1
  }
};

export const updatedDepositAccount: { data: DepositAccount } = {
  data: {
    id: "depacc_1234567890",
    object: "customer_deposit_account",
    customer_id: "cus_1234567890",
    source_country: "US",
    status: "active",
    destination: {
      type: "external_address",
      asset: "USDC",
      chain: "ethereum",
      address: "0x1234567890abcdef1234567890abcdef12345678",
      memo: null,
      beneficiary_info: {
        beneficiary_name: "John Doe",
        beneficiary_dob: "1990-01-01",
        beneficiary_id_doc_number: "12345678",
        beneficiary_address: {
          street: "123 4th Ave S",
          city: "Minneapolis",
          state_province: "MN",
          postal_code: "55416",
          country: "US"
        }
      },
      transfer_purpose: "SALARY",
      is_self_transfer: true,
      beneficiary_receiving_wallet_type: "non_custodial",
      beneficiary_institution_name: "Acme Inc."
    },
    deposit_instructions: {
      account_number: "9801234567",
      routing_number: "021214891",
      bank_name: "Cross River Bank",
      bank_country: "US",
      bank_address: "2115 Linwood Avenue, Fort Lee, NJ 07024",
      account_holder_name: "OwlTing Inc."
    },
    commission: {
      percentage: 0.5,
      amount: 25
    },
    application_reference_id: "ref-0001",
    created_at: "2026-06-10T00:00:00+00:00",
    updated_at: "2026-06-10T00:00:00+00:00"
  }
};

export const simulatedDeposits: { data: SimulatedDepositAccountPayment }[] = [
  {
    data: {
      simulated: true,
      rail_payment_id: "sim_9f2c1d7a",
      method: "DOMESTIC_WIRE",
      classified_as: "deposit"
    }
  },
  {
    data: {
      simulated: true,
      rail_payment_id: "sim_9f2c1d7a",
      method: "ACH_PUSH",
      classified_as: "micro_deposit"
    }
  }
];

export const requestedBalanceAccounts: { data: BalanceAccount }[] = [
  {
    data: {
      status: "active",
      unavailable_reason: null,
      account_number: "123456789012",
      routing_number: "021214891",
      bank_name: "Cross River Bank",
      bank_address: "2115 Linwood Ave, Fort Lee, NJ 07024",
      account_holder_name: "John Doe",
      topup_fee: {
        fixed: "5.00",
        bps: 0
      },
      balance: {
        current: "0.00",
        reserved: "0.00",
        spendable: "0.00"
      },
      activated_at: "2026-12-02T08:00:00+00:00"
    }
  },
  {
    data: {
      status: "provisioning",
      unavailable_reason: null
    }
  }
];

export const balanceAccounts: { data: BalanceAccount }[] = [
  {
    data: {
      status: "active",
      unavailable_reason: null,
      account_number: "123456789012",
      routing_number: "021214891",
      bank_name: "Cross River Bank",
      bank_address: "2115 Linwood Ave, Fort Lee, NJ 07024",
      account_holder_name: "John Doe",
      topup_fee: {
        fixed: "5.00",
        bps: 0
      },
      balance: {
        current: "2480.15",
        reserved: "1008.90",
        spendable: "1471.25"
      },
      activated_at: "2026-11-30T08:00:00+00:00"
    }
  },
  {
    data: {
      status: "provisioning",
      unavailable_reason: null
    }
  },
  {
    data: {
      status: "not_requested",
      unavailable_reason: null
    }
  },
  {
    data: {
      status: "unavailable",
      unavailable_reason: "country_not_eligible"
    }
  }
];

export const transactionPage: CursorPage<BalanceAccountTransaction> = {
  data: [
    {
      id: "ble_01",
      group_id: "blg_01",
      type: "hold",
      kind: "hold",
      amount: "-1008.90",
      balance_after: "1471.25",
      rail: null,
      counterparty_name: null,
      transfer_uuid: "transfer_abc",
      created_at: "2026-11-30T09:00:00+00:00"
    },
    {
      id: "ble_00",
      group_id: "blg_00",
      type: "topup",
      kind: "topup",
      amount: "3000.00",
      balance_after: "3000.00",
      rail: "domestic_wire",
      counterparty_name: "JOHN DOE",
      transfer_uuid: null,
      created_at: "2026-11-30T08:30:00+00:00"
    }
  ],
  next_cursor: "eyJpZCI6MTIzfQ"
};

export const depositAddresses: BalanceAccountDepositAddresses[] = [
  {
    data: [
      {
        family: "evm",
        address: "0x7777777777777777777777777777777777777777",
        chains: [
          "ethereum",
          "polygon",
          "arbitrum",
          "optimism",
          "avalanche",
          "base"
        ]
      },
      {
        family: "solana",
        address: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
        chains: [
          "solana"
        ]
      }
    ],
    minimum: "50.00"
  },
  {
    data: [],
    minimum: "50.00"
  }
];

export const cryptoDepositPage: CursorPage<BalanceAccountCryptoDeposit> = {
  data: [
    {
      id: "9b1f3c2e-6d0a-4a7b-8f51-1c2d3e4f5a6b",
      chain: "polygon",
      tx_hash: "0x5e1c…",
      log_index: 3,
      token: "USDC",
      amount: "12500.00",
      from_address: "0x8ba1f109551bd432803012645ac136ddd64dba72",
      status: "credited",
      group_id: "blg_01",
      detected_at: "2026-12-02T07:59:00+00:00",
      credited_at: "2026-12-02T08:05:00+00:00"
    }
  ],
  next_cursor: null
};

export const simulatedTopups: { data: SimulatedBalanceAccountPayment }[] = [
  {
    data: {
      simulated: true,
      rail_payment_id: "sim_9f2c1d7a",
      method: "DOMESTIC_WIRE",
      classified_as: "topup",
      refused_reason: null
    }
  },
  {
    data: {
      simulated: true,
      rail_payment_id: "sim_9f2c1d7a",
      method: "DOMESTIC_WIRE",
      classified_as: "refused",
      refused_reason: "usd_account_not_own_name"
    }
  }
];
