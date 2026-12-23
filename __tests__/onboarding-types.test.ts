// Type-level tests: `tsc --noEmit` checks the fixtures and the @ts-expect-error lines; bun runs the trivial assertions.
import { describe, expect, test } from 'bun:test';
import type {
  ApplicantPerson,
  AssociatedPerson,
  BusinessOnboardingCompany,
  EquityHolderPerson,
  IdentityDocumentType,
  IndividualOnboardingRequest,
  OnboardingStatus,
  OwlPaySDK,
  PurposeOfUse,
  RepresentativePerson,
  StartBusinessOnboardingRequest,
  UpdateBusinessOnboardingRequest,
  UpgradeIndividualOnboardingRequest,
} from '../src/index.ts';
import * as fx from './onboarding-fixtures.ts';

type RequiredKeys<T> = { [K in keyof T]-?: {} extends Pick<T, K> ? never : K }[keyof T];
type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const isTrue = <T extends true>(value: T) => expect<boolean>(value).toBe(true);

const { company, associated_persons, company_files } = fx.business;

describe('business onboarding types', () => {
  test('require exactly the documented company fields', () => {
    isTrue<
      Equal<
        RequiredKeys<BusinessOnboardingCompany>,
        | 'business_name'
        | 'registration_number'
        | 'country'
        | 'incorporation_date'
        | 'type'
        | 'description'
        | 'industry'
        | 'register_address'
        | 'business_address'
        | 'url'
        | 'has_bearer_shares'
        | 'purpose_of_registration'
        | 'estimated_number_of_transactions'
        | 'estimated_amount_of_transactions'
        | 'has_vasp_relationship'
        | 'source_of_funds'
        | 'transfers_funds_for_clients'
        | 'tax_id'
      >
    >(true);
  });

  test('require the documented fields per person type', () => {
    type Common =
      | 'type' | 'first_name' | 'last_name' | 'id_type' | 'id_number' | 'birthday' | 'gender' | 'nationality'
      | 'residential_address' | 'identity_files';
    isTrue<Equal<RequiredKeys<RepresentativePerson>, Common | 'position' | 'permanent_address' | 'phone'>>(true);
    isTrue<Equal<RequiredKeys<ApplicantPerson>, Common | 'email'>>(true);
    isTrue<
      Equal<
        RequiredKeys<EquityHolderPerson>,
        | Common | 'email' | 'permanent_address' | 'phone' | 'equity' | 'has_control' | 'is_signer'
        | 'relationship_established_at' | 'tax_jurisdiction_country'
      >
    >(true);

    const { email: _email, ...withoutEmail } = fx.equityHolder;
    // @ts-expect-error an equity holder needs an email
    const holder: AssociatedPerson = { ...withoutEmail, type: 'equity_holder' };
    // @ts-expect-error a person needs a known type
    const unknownType: AssociatedPerson = { ...fx.equityHolder, type: 'friend' };
    expect([holder, unknownType]).toHaveLength(2);
  });

  test('start needs all three sections', () => {
    // @ts-expect-error company_files is missing
    const request: StartBusinessOnboardingRequest = { company, associated_persons };
    expect([request, fx.businessFromReference]).toHaveLength(2);
  });

  test('update takes any section, but at least one', () => {
    const accepted: UpdateBusinessOnboardingRequest[] = [
      { company },
      { associated_persons: [fx.equityHolder] },
      { company_files },
      { company, company_files },
      { company, associated_persons, company_files },
    ];
    // @ts-expect-error at least one section
    const empty: UpdateBusinessOnboardingRequest = {};
    // @ts-expect-error an undefined section does not count
    const undefinedSection: UpdateBusinessOnboardingRequest = { company: undefined };
    // @ts-expect-error a section replaces the stored one, so it must be complete
    const partialSection: UpdateBusinessOnboardingRequest = { company: { business_name: 'Acme' } };
    // @ts-expect-error a request is needed
    const noRequest = (s: OwlPaySDK) => s.businessOnboarding.update('cus_1');
    expect([...accepted, empty, undefinedSection, partialSection, noRequest]).toHaveLength(9);
  });
});

describe('individual onboarding types', () => {
  test('accept the documented requests for both levels', () => {
    const accepted: IndividualOnboardingRequest[] = [fx.level1, fx.level2, fx.level2Abroad];
    expect(accepted.map((r) => r.kyc_level)).toEqual([1, 2, 2]);
  });

  test('reject incomplete or mixed submissions', () => {
    const { ssn: _ssn, ...withoutTaxNumber } = fx.level2;
    const { identity_document: _doc, ...withoutDocument } = fx.level2;
    const rejected: IndividualOnboardingRequest[] = [
      // @ts-expect-error kyc_level is required
      { nationality: 'US', residence: { country: 'US', state: 'WA' } },
      // @ts-expect-error level 1 needs a state
      { kyc_level: 1, nationality: 'US', residence: { country: 'US' } },
      // @ts-expect-error level 1 takes no level 2 fields
      { kyc_level: 1, nationality: 'US', residence: { country: 'US', state: 'WA' }, ssn: fx.SSN },
      // @ts-expect-error level 2 needs the full set
      { kyc_level: 2, nationality: 'US', residence: { country: 'US', state: 'WA' } },
      // @ts-expect-error level 2 needs an ssn or a tax_id
      withoutTaxNumber,
      // @ts-expect-error level 2 needs an identity document
      withoutDocument,
      // @ts-expect-error ssn and tax_id exclude each other
      { ...fx.level2, ssn: fx.SSN, tax_id: fx.TAX_ID },
      // @ts-expect-error level 3 needs an upgrade
      { ...fx.level2, kyc_level: 3 },
    ];
    expect(rejected).toHaveLength(8);
  });

  test('resubmit takes the same full submission as start', () => {
    type Start = Parameters<OwlPaySDK['individualOnboarding']['start']>;
    type Resubmit = Parameters<OwlPaySDK['individualOnboarding']['resubmit']>;
    isTrue<Equal<Start, Resubmit>>(true);
  });

  test('upgrade takes the level 2 information or a reason', () => {
    const accepted: UpgradeIndividualOnboardingRequest[] = [fx.toLevel2, fx.toLevel3];
    const rejected: UpgradeIndividualOnboardingRequest[] = [
      // @ts-expect-error neither upgrade is empty
      {},
      // @ts-expect-error kyc_level comes from the current level
      { ...fx.toLevel2, kyc_level: 2 },
      // @ts-expect-error country and state come from level 1
      { ...fx.toLevel2, residence: { ...fx.toLevel2.residence, country: 'US' } },
      // @ts-expect-error Harbor refuses the level 2 information together with a reason
      { ...fx.toLevel2, ...fx.toLevel3 },
    ];
    expect([...accepted, ...rejected]).toHaveLength(6);
  });
});

test('fixed lists accept values that Harbor adds later', () => {
  const status: OnboardingStatus = 'some_new_status';
  const documentType: IdentityDocumentType = 'SOME_NEW_DOCUMENT';
  const purpose: PurposeOfUse = 'someNewPurpose';
  const changed: BusinessOnboardingCompany = {
    ...company,
    type: 'someNewType',
    source_of_funds: 'SOME_NEW_SOURCE',
    purpose_of_registration: 'someNewPurpose',
  };
  expect([status, documentType, purpose, changed]).toHaveLength(4);
});

test('responses match the documented examples', () => {
  const nextLevel: number | null = fx.individualVerified.data.next_level;
  const code: number | undefined = fx.businessActionRequired.data.pending_requirements?.[0]?.resultCode;
  expect([nextLevel, code]).toEqual([3, 109]);
  expect(fx.individualActionRequired.data.pending_requirements[0]?.source).toBe('provider_error');
});
