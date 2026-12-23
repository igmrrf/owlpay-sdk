// Request and response examples from the Harbor guides and API reference. All of the data is made up.
import type {
  AssociatedPerson,
  BusinessOnboardingResponse,
  IndividualLevel1Request,
  IndividualLevel2Request,
  IndividualOnboardingResponse,
  StartBusinessOnboardingRequest,
  UpgradeToLevel2Request,
  UpgradeToLevel3Request,
} from '../src/index.ts';

export const SSN = '123456789';
export const TAX_ID = 'EIN-SECRET-42';
export const IMAGE = 'QkFTRTY0LUlNQUdF';
export const FILE = 'QkFTRTY0LUZJTEU=';

const home = { street: '200 Pine St', city: 'Richmond', state: 'VA', country: 'US', postal_code: '23219' };
const passport = [{ file_type: 'PASSPORT', part: 'FRONT', country: 'US', file: IMAGE }];

/** Guide example of a US corporation. */
export const business: StartBusinessOnboardingRequest = {
  company: {
    name: 'Acme US Inc',
    business_name: 'Acme',
    registration_number: 'REG123456',
    country: 'US',
    incorporation_date: '2020-01-01',
    type: 'corporation',
    description: 'Software publishers',
    industry: 'software_publishers',
    register_address: { street: '100 Main St', city: 'Richmond', state: 'VA', postal_code: '23218' },
    business_address: { street: '100 Main St', city: 'Richmond', state: 'VA', country: 'US', postal_code: '23218' },
    phone_country_code: 'US',
    phone_number: '2025550100',
    email: 'ops@acme.example',
    url: 'https://acme.example',
    has_bearer_shares: false,
    purpose_of_registration: 'receiptAndPayment',
    estimated_number_of_transactions: 100,
    estimated_amount_of_transactions: 50000,
    country_of_operation: ['US'],
    has_vasp_relationship: false,
    source_of_funds: 'BUSINESS_INCOME',
    transfers_funds_for_clients: false,
    tax_id: TAX_ID,
  },
  associated_persons: [
    {
      type: 'representative',
      first_name: 'Ada',
      last_name: 'Smith',
      id_type: 'PASSPORT',
      id_number: 'A1234567',
      birthday: '1990-01-01',
      gender: 'F',
      nationality: 'US',
      position: 'director',
      residential_address: home,
      permanent_address: home,
      phone: { country: 'US', number: '4045550101' },
      identity_files: passport,
    },
    {
      type: 'applicant',
      first_name: 'Ben',
      last_name: 'Jones',
      id_type: 'PASSPORT',
      id_number: 'B7654321',
      birthday: '1988-03-03',
      gender: 'M',
      nationality: 'US',
      email: 'ben@acme.example',
      residential_address: home,
      identity_files: passport,
    },
  ],
  company_files: [
    { file_type: 'corporate_registration_documents', files: [FILE] },
    { file_type: 'organization_chart', files: [FILE, FILE] },
  ],
};

/** Every nullable field of the API reference as `null`, with the reference's own example values elsewhere. */
export const businessFromReference: StartBusinessOnboardingRequest = {
  company: {
    business_name: 'Acme',
    registration_number: 'REG123456',
    country: 'TW',
    incorporation_date: '2020-01-01',
    type: 'limitedLiabilityCompany',
    description: 'Cross-border e-commerce of consumer electronics.',
    industry: 'manufacture_computers',
    register_address: { street: '1 Main St', city: 'Taipei', state: null, postal_code: '100' },
    business_address: { street: '2 Biz Rd', city: 'Taipei', state: null, country: 'TW', postal_code: '101' },
    phone_country_code: null,
    phone_number: null,
    business_phone: null,
    url: 'https://acme.example',
    has_bearer_shares: false,
    purpose_of_registration: 'receiptAndPayment',
    estimated_number_of_transactions: 100,
    estimated_amount_of_transactions: 50000,
    has_vasp_relationship: false,
    vasp_relationship_description: null,
    source_of_funds: 'BUSINESS_INCOME',
    source_of_funds_other: null,
    transfers_funds_for_clients: true,
    compliance_screening_explanation: null,
    tax_id: 'EIN123456',
  },
  associated_persons: [
    {
      type: 'controller',
      first_name: 'Ada',
      last_name: 'Wang',
      id_type: 'PASSPORT',
      id_number: 'A123456789',
      birthday: '1990-01-01',
      gender: 'F',
      nationality: 'TW',
      position: 'CEO',
      email: null,
      residential_address: { street: '3 Home St', city: 'Taipei', state: null, country: 'TW', postal_code: '100' },
      permanent_address: null,
      phone: null,
      equity: null,
      has_control: null,
      is_signer: null,
      relationship_established_at: null,
      tax_jurisdiction_country: null,
      ssn: null,
      identity_files: [{ file_type: 'PASSPORT', part: 'FRONT', country: 'TW', file: IMAGE }],
    },
  ],
  company_files: [{ file_type: 'corporate_registration_documents', files: [FILE] }],
};

export const equityHolder: AssociatedPerson = {
  type: 'equity_holder',
  first_name: 'Ada',
  last_name: 'Wang',
  id_type: 'PASSPORT',
  id_number: 'A123456789',
  birthday: '1990-01-01',
  gender: 'F',
  nationality: 'US',
  email: 'ada@acme.example',
  residential_address: home,
  permanent_address: home,
  phone: { country: 'TW', number: '900000000' },
  equity: 35.5,
  has_control: true,
  is_signer: false,
  relationship_established_at: '2020-02-02',
  tax_jurisdiction_country: 'TW',
  ssn: SSN,
  identity_files: passport,
};

export const businessProcessing: BusinessOnboardingResponse = {
  data: {
    id: 'onb_1234567890',
    customer_id: 'cus_1',
    applicant: 'company',
    status: 'processing',
    submitted_at: null,
    created_at: '2026-06-12T06:35:50.000000Z',
    updated_at: '2026-06-12T06:35:50.000000Z',
  },
};

export const businessActionRequired: BusinessOnboardingResponse = {
  data: {
    ...businessProcessing.data,
    status: 'action_required',
    pending_requirements: [{ resultCode: 109, description: 'Proof of business operating address is required.' }],
    updated_at: '2026-06-12T07:02:11.000000Z',
  },
};

export const level1: IndividualLevel1Request = {
  kyc_level: 1,
  nationality: 'US',
  residence: { country: 'US', state: 'WA' },
};

export const level2: IndividualLevel2Request = {
  kyc_level: 2,
  nationality: 'US',
  residence: {
    country: 'US',
    state: 'WA',
    street: '200 Pine St',
    sub_street: 'Apt 5',
    city: 'Seattle',
    postal_code: '98101',
  },
  occupation: 'legislators_and_senior_officials',
  purpose_of_use: ['payments'],
  ssn: SSN,
  phone_country_code: 'US',
  phone_number: '+14045550101',
  identity_document: { type: 'PASSPORT', country: 'US', front: IMAGE },
};

/** Not a US resident: `tax_id` instead of `ssn`, and no `state`. */
export const level2Abroad: IndividualLevel2Request = {
  kyc_level: 2,
  nationality: 'TW',
  residence: { country: 'TW', street: '3 Home St', sub_street: '2F', city: 'Taipei', postal_code: '100' },
  occupation: 'software_engineer',
  purpose_of_use: ['savingsHolding', 'other'],
  purpose_of_use_other: 'Family support',
  tax_id: TAX_ID,
  ssn: null,
  identity_document: { type: 'NATIONAL_ID', country: 'TW', front: IMAGE, back: IMAGE },
};

export const toLevel2: UpgradeToLevel2Request = {
  residence: { street: '200 Pine St', sub_street: 'Apt 5', city: 'Seattle', postal_code: '98101' },
  occupation: 'legislators_and_senior_officials',
  purpose_of_use: ['payments'],
  ssn: SSN,
  identity_document: { type: 'PASSPORT', country: 'US', front: IMAGE },
};

export const toLevel3: UpgradeToLevel3Request = {
  reason: 'Requesting a higher monthly limit for increased contractor payouts.',
};

export const individualProcessing: IndividualOnboardingResponse = {
  data: {
    status: 'processing',
    kyc_level: null,
    next_level: null,
    transfers_blocked: true,
    rfi_link: null,
    pending_requirements: [],
  },
};

export const individualVerified: IndividualOnboardingResponse = {
  data: {
    status: 'verified',
    kyc_level: 2,
    next_level: 3,
    transfers_blocked: false,
    rfi_link: null,
    pending_requirements: [],
  },
};

export const individualActionRequired: IndividualOnboardingResponse = {
  data: {
    status: 'action_required',
    kyc_level: 1,
    next_level: null,
    transfers_blocked: true,
    rfi_link: null,
    pending_requirements: [
      { source: 'provider_error', description: 'Validation failed - file size must be at least 100 KB' },
    ],
  },
};

export const level3Requested: IndividualOnboardingResponse = {
  data: {
    status: 'requested',
    requested_at: '2026-09-09T07:40:00+00:00',
    kyc_level: 2,
    next_level: null,
    transfers_blocked: false,
    rfi_link: null,
    pending_requirements: [],
  },
};
