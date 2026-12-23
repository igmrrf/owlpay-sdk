import type { FileInput } from "./file-input.ts";

// ─── Customer Types ───────────────────────────────────────────────────────────

/**
 * Customer onboarding status.
 *
 * @remarks
 * Sources disagree: `request_for_information` is listed by the API reference but not by the status-definitions guide,
 * which says an open RFI changes `state` (to `update_required`), not `status`. It is kept for
 * compatibility and may never be returned.
 */
export type CustomerStatus =
  | "deactivated"
  | "unfinished"
  | "finished"
  | "verifying"
  | "verified"
  | "rejected"
  | "declined"
  | "request_for_information";

/**
 * Customer-facing onboarding state, derived from `status` plus any open RFI.
 *
 * Mapping (Harbor status-definitions guide): `unfinished` → `not_started`, `finished` → `in_progress`,
 * `verifying` → `pending_review`, `verified` → `verified`, `rejected` or any open RFI → `update_required`,
 * `declined` → `declined`, `deactivated` → `suspended`.
 */
export type CustomerState =
  | "not_started"
  | "in_progress"
  | "pending_review"
  | "verified"
  | "update_required"
  | "declined"
  | "suspended";

export type CustomerType = "individual" | "business";

/** Address object used by KYC-delegated customers (request and response). */
export interface CustomerAddress {
  city: string;
  street: string;
  /**
   * ISO 3166-1 alpha-2 country code.
   *
   * @remarks Sources disagree: the API reference also describes this as alpha-3 in one place; its
   * property description and example use alpha-2.
   */
  country: string;
  postal_code: string;
  /** Optional when `country` has no ISO 3166-2 subdivisions. */
  state_province?: string | null | undefined;
}

/** Fields accepted by `POST /api/v1/customers` for both customer types. */
interface CreateCustomerRequestBase {
  email: string;
  /** ISO 3166-1 alpha-2 code, 2 characters. */
  phone_country_code?: string | null | undefined;
  phone_number?: string | null | undefined;
  /** Visible to your application only. Max 500 characters. */
  description?: string | null | undefined;
  /** Name/reference of the downstream financial institution that compiled the KYC/KYB data. */
  intermediary_fi_reference?: string | null | undefined;
  /** Where to send the customer after they sign the agreement. Must be a valid URL. */
  agreement_redirect_url?: string | null | undefined;
  /**
   * (KYC-delegated only) ISO 3166-1 alpha-2 code. Individual: nationality. Business: incorporation country.
   */
  country?: string | undefined;
  /** (KYC-delegated only) Personal ID / passport number, or company registration / tax ID. */
  identification_number?: string | undefined;
  /** (KYC-delegated only) Residential (individual) or business address. */
  address?: CustomerAddress | undefined;
}

export interface CreateIndividualCustomerRequest extends CreateCustomerRequestBase {
  type: "individual";
  first_name: string;
  middle_name?: string | null | undefined;
  last_name: string;
  /**
   * Date of birth, `YYYY-MM-DD`.
   *
   * @remarks
   * Sources disagree: the Harbor guide lists `birth_date` as required for every individual, while the
   * API reference marks it as a KYC-delegated field. It is optional here; send it for individuals unless
   * you know your application does not need it.
   */
  birth_date?: string | undefined;
}

export interface CreateBusinessCustomerRequest extends CreateCustomerRequestBase {
  type: "business";
  company_name: string;
  /** (KYC-delegated business) Incorporation date, `YYYY-MM-DD`. */
  incorporation_date?: string | undefined;
}

/**
 * Body for `POST /api/v1/customers`. Discriminated on `type`: individuals need `first_name` and
 * `last_name`; businesses need `company_name`. Both need `email`.
 */
export type CreateCustomerRequest =
  | CreateIndividualCustomerRequest
  | CreateBusinessCustomerRequest;

/**
 * A Harbor Customer (individual or business).
 *
 * Fields marked optional are missing from at least one documented response shape (older API
 * reference examples, business customers, or KYC-delegated applications).
 */
export interface Customer {
  uuid: string;
  /** Always `"customer"` when present. */
  object?: "customer";
  status: CustomerStatus;
  /**
   * @remarks Documented in the Harbor guides only.
   */
  state?: CustomerState;
  type: CustomerType;
  /** Individuals only; absent or `null` for business customers. */
  first_name?: string | null;
  middle_name?: string | null;
  /** Individuals only; absent or `null` for business customers. */
  last_name?: string | null;
  /** Businesses only. */
  company_name?: string | null;
  email: string;
  phone_country_code: string | null;
  phone_number: string | null;
  /** `YYYY-MM-DD`. Individuals only; absent or `null` for business customers. */
  birth_date?: string | null;
  is_bank_account_linkable?: boolean;
  is_card_linkable?: boolean;
  /** Omitted when the application is KYC-delegated. */
  has_signed_agreement?: boolean;
  /** Omitted when the application is KYC-delegated. Append `&theme=light|dark|auto` to theme the page. */
  agreement_link?: string;
  /**
   * Hosted identity-verification link.
   *
   * @remarks
   * Sources disagree: named `kyc_link` in the API reference (`null` for business, verified and KYC-delegated customers),
   * but the Harbor guide examples return `verification_link` instead. Read both until the live API is
   * confirmed: `customer.verification_link ?? customer.kyc_link`.
   */
  kyc_link?: string | null;
  /**
   * Hosted KYC/KYB verification link. Omitted when the application is KYC-delegated.
   *
   * @remarks Sources disagree: see {@link Customer.kyc_link} for which name the API returns.
   */
  verification_link?: string | null;
  /** Link for answering an open request for information (RFI); `null` when none is open. */
  rfi_link?: string | null;
  intermediary_fi_reference?: string | null;
  description: string | null;
  /** (KYC-delegated only) ISO 3166-1 alpha-2 country code. */
  country?: string;
  /** (KYC-delegated only) */
  identification_number?: string;
  /** (KYC-delegated only) */
  address?: CustomerAddress;
  created_at: string;
  updated_at: string;
}

export interface CustomerResponse {
  data: Customer;
}

/** Query parameters for `GET /api/v1/customers`. Undefined values are not sent. */
export interface ListCustomersParams {
  type?: CustomerType | undefined;
  status?: CustomerStatus | undefined;
  /**
   * Partial, case-insensitive match.
   * @remarks Documented in the API reference only.
   */
  email?: string | undefined;
  /**
   * Customers created on or after this date (`YYYY-MM-DD`).
   * @remarks Documented in the API reference only.
   */
  created_from?: string | undefined;
  /**
   * Customers created on or before this date (`YYYY-MM-DD`).
   * @remarks Documented in the API reference only.
   */
  created_to?: string | undefined;
  /** Page number, starting at 1. Page size is set by the server. */
  page?: number | undefined;
}

/** Response of `DELETE /api/v1/customers/{uuid}`. */
export interface DeleteCustomerResponse {
  message: string;
  data: null;
}

/** Body of `POST /api/v1/customers/{uuid}/agreement_link`. */
export interface CustomerAgreementLinkRequest {
  /** Where to send the customer after they accept the agreement. Must be a valid URL. */
  redirect_url?: string | undefined;
}

export interface CustomerAgreementLinkResponse {
  data: {
    /** A new link on every call. Append `&theme=light|dark|auto` to theme the page. */
    agreement_link: string;
  };
}

// ─── Customer Document Types ──────────────────────────────────────────────────

/** Open union: Harbor can add document types. `documents.types()` returns the current ones. */
export type DocumentType =
  | "INVOICE"
  | "ID_DOCUMENT"
  | "PROOF_OF_ADDRESS"
  | "FORMATION_DOCUMENT"
  | "ORG_STRUCTURE"
  | "BENEFICIARY_OWNERS_IDENTITY_DOCUMENT"
  | "CONTRACT"
  | "AGREEMENT"
  | "BILL_OF_LADING_OR_TRANSPORT_DOCUMENTS"
  | "ADDITIONAL_DOCUMENTS"
  | (string & {});

/** One entry of `document_types` in {@link DocumentTypesResponse}. */
export interface DocumentTypeInfo {
  value: DocumentType;
  /** Display name, such as `Passport / ID card`. */
  label: string;
  /**
   * `true`: the document describes one payment and can be attached to one transfer only. `false`: it can be attached to
   * several transfers until it expires.
   */
  transaction_scoped: boolean;
  /** `true`: `description` is required on upload. */
  requires_description: boolean;
}

/** Current file limits, from {@link DocumentTypesResponse}. */
export interface DocumentLimits {
  /** Lower case, without a dot, such as `pdf`. */
  allowed_extensions: string[];
  max_file_size_bytes: number;
  /** Applies to images only. */
  min_image_size_bytes: number;
  /**
   * @remarks Sources disagree: the API reference example for this field is 500; the Harbor guides show 255, which is
   * also the limit that the API reference gives for the upload itself.
   */
  max_description_length: number;
  max_files_per_type_per_transfer: number;
  max_documents_per_transfer: number;
  expires_after_days: number;
}

/** Response of `GET /api/v1/customers/document-types`. */
export interface DocumentTypesResponse {
  data: {
    document_types: DocumentTypeInfo[];
    limits: DocumentLimits;
  };
}

/** Input of `documents.upload`. The SDK sends it as `multipart/form-data`. */
export interface UploadDocumentRequest {
  /**
   * The file contents: PDF, JPG or PNG, up to 8 MB; images at least 100 KB. The SDK does not check this. Read the live
   * limits from `documents.types()`.
   */
  file: FileInput;
  /**
   * File name with its extension, such as `invoice.pdf`. Defaults to `file.name` when `file` is a `File`. Required for
   * any other input: without a name the upload throws before anything is sent.
   */
  fileName?: string | undefined;
  document_type: DocumentType;
  /**
   * Required when `document_type` is `ADDITIONAL_DOCUMENTS`, or any other type with `requires_description: true` in
   * `documents.types()`. `null` is not sent.
   *
   * @remarks Sources disagree: the API reference and the Harbor guides give a maximum of 255 characters for the upload;
   * the API reference example of `documents.types()` gives 500 (`limits.max_description_length`). 255 is the safe limit.
   */
  description?: string | null | undefined;
}

/** A document that belongs to a customer. */
export interface CustomerDocument {
  /** `doc_...`. Pass it in `compliance_document_ids`, or to `transfers.attachDocuments`. */
  id: string;
  document_type: DocumentType;
  description: string | null;
  file_name: string;
  mime_type: string;
  /** In bytes. */
  size: number;
  /** 7 days after the upload. An expired document cannot be attached to a transfer. */
  expires_at: string;
  is_expired: boolean;
  /** IDs of the transfers that the document is attached to. */
  transfers: string[];
  created_at: string;
}

export interface CustomerDocumentResponse {
  data: CustomerDocument;
}

/** Response of `transfers.attachDocuments` and `transfers.listDocuments`. Not paginated. */
export interface TransferDocumentsResponse {
  data: CustomerDocument[];
}

/** Query params of `GET /api/v1/customers/{uuid}/documents`. */
export interface ListDocumentsParams {
  document_type?: DocumentType | undefined;
  /** Only documents attached to this transfer. */
  transfer_id?: string | undefined;
  /**
   * Page number, starting at 1. Page size is set by the server.
   *
   * @remarks Sources disagree: the API reference does not list this query parameter, but the pagination links in its
   * example response use it.
   */
  page?: number | undefined;
}

// ─── RFI Types ────────────────────────────────────────────────────────────────

/** One choice of a `select` or `multi_select` question. Answer with the `value`, not the `label`. */
export interface RfiQuestionOption {
  label: string;
  value: string;
}

/** Limits of the answer to one question. Which ones are present depends on the question `type`. */
export interface RfiQuestionLimit {
  /** `short_answer` questions of a customer: the shortest and longest answer. */
  length?: { min: number; max: number };
  /** `file` questions: how many files. */
  count?: { min: number; max: number };
  /** `file` questions: the size of each file in KB. Harbor documents `min` for customers only. */
  size?: { min?: number; max: number };
  /** `file` questions: the accepted file types, such as `pdf`. */
  acceptType?: string[];
}

export interface RfiQuestion {
  /** Use it as the key in `answers` or `files`. */
  key: string;
  label: string;
  /** `number`, `boolean` and `group` are documented for transfers only. */
  type:
    | "short_answer"
    | "select"
    | "multi_select"
    | "file"
    | "number"
    | "boolean"
    | "group"
    | (string & {});
  required: boolean;
  /** Set for `select` and `multi_select` questions. `null` or absent otherwise. */
  options?: RfiQuestionOption[] | null;
  /**
   * An empty array when there are no limits, so check `Array.isArray(limit)` before you read them.
   *
   * @remarks Sources disagree: always an object in the schema of the API reference, `[]` in its examples when there are
   * no limits, and `{}` in the Harbor guides.
   */
  limit: RfiQuestionLimit | never[];
}

/** A file in the submitted answers of an {@link Rfi}. */
export interface RfiAnswerFile {
  original_name: string;
  /** In bytes. */
  size: number;
  mime: string;
}

/** A request for information (RFI) that Harbor raised on a customer or on a transfer. */
export interface Rfi {
  /** `cpn`: from the payment network, transfers only. `general`: from compliance. Always `general` for a customer. */
  type: "general" | "cpn" | (string & {});
  /**
   * - `pending`: waiting for the answers.
   * - `answered`: already submitted. An RFI can be answered only once.
   * - `requires_manual_review`: cannot be answered with the API. Use the hosted page, the `rfi_link` of the customer or
   *   transfer.
   */
  status: "pending" | "answered" | "requires_manual_review" | (string & {});
  /** Escalation level of a `cpn` RFI, 1 to 3. `null` for a customer. */
  level: number | null;
  /** ISO 8601 deadline of a `cpn` RFI: Harbor rejects the transfer after it. `null` for a `general` RFI. */
  expire_date: string | null;
  description: string | null;
  /** Empty when a customer RFI is in `requires_manual_review`. */
  questions: RfiQuestion[];
  /**
   * The submitted answers by question `key`. `null` until answered. Harbor shows only text answers and, for customers,
   * lists of files.
   */
  answers: Record<string, string | string[] | RfiAnswerFile[]> | null;
}

export interface RfiResponse {
  data: Rfi;
}

/**
 * A file that answers a question. Pass `{ file, fileName }` for a `Blob`, a `Uint8Array` (`Buffer`) or an `ArrayBuffer`:
 * without a name the call throws before anything is sent. A `File` has its own name.
 */
export type RfiFile = FileInput | { file: FileInput; fileName?: string | undefined };

/** Answers by question `key`: one string, or an array with each value of a `multi_select` question. */
export type RfiAnswers = Record<string, string | string[]>;

/**
 * Files by question `key`. Each file can be up to 20 MB: PDF, JPG, PNG, DOC or DOCX. The `limit` of the question can be
 * stricter, and a customer's file that is not a PDF must be at least 100 KB. The SDK does not check this.
 *
 * - One file: the only form that a payment network (`cpn`) question accepts.
 * - An array: for `general` questions, which can take several files.
 *
 * @remarks Sources disagree: only the Harbor guides say that a `general` RFI of a transfer also accepts one file without
 * an array. An array works in both.
 */
export type RfiFiles = Record<string, RfiFile | RfiFile[]>;

/**
 * Input of `customers.answerRfi` and `transfers.answerRfi`. Answer every required question in one call. `answers` can be
 * left out when every question is a `file` question.
 */
export type AnswerRfiRequest =
  | { answers: RfiAnswers; files?: RfiFiles | undefined }
  | { answers?: RfiAnswers | undefined; files: RfiFiles };

// ─── Onboarding Types ─────────────────────────────────────────────────────────

/**
 * Status of an onboarding. Open union: Harbor can add values.
 *
 * `action_required` covers everything to fix and resend, including a correctable rejection. `declined` is final.
 */
export type OnboardingStatus =
  | "processing"
  | "action_required"
  | "submitted"
  | "verified"
  | "declined"
  | "failed"
  | (string & {});

/** Open union. Which types a country accepts, and which sides each one needs, depends on the country. */
export type IdentityDocumentType =
  | "NATIONAL_ID"
  | "PASSPORT"
  | "DRIVER_LICENCE"
  | "RESIDENCE_PERMIT"
  | (string & {});

/** Address in a business onboarding request. */
export interface OnboardingAddress {
  street: string;
  city: string;
  /** State or province. */
  state?: string | null | undefined;
  /** ISO 3166-1 alpha-2 code. */
  country: string;
  postal_code: string;
}

/** Phone number in a business onboarding request. */
export interface OnboardingPhone {
  /** ISO 3166-1 alpha-2 code of the phone number. */
  country: string;
  /** Digits only. */
  number: string;
}

/** The company profile of a business onboarding. */
export interface BusinessOnboardingCompany {
  /**
   * Legal company name. Also changes the customer.
   *
   * @remarks Sources disagree: the API reference accepts it in `update` only; the Harbor guide also sends it in `start`.
   */
  name?: string | undefined;
  /**
   * Contact email of the company. Also changes the customer.
   *
   * @remarks Sources disagree: the API reference accepts it in `update` only; the Harbor guide also sends it in `start`.
   */
  email?: string | undefined;
  /** Trading name (doing business as). */
  business_name: string;
  registration_number: string;
  /** Country of incorporation, ISO 3166-1 alpha-2. */
  country: string;
  /** `YYYY-MM-DD`. */
  incorporation_date: string;
  type:
    | "soleProprietorship"
    | "partnerships"
    | "limitedLiabilityCompany"
    | "corporation"
    | "corporationPublic"
    | "cooperative"
    | "nonProfitOrganization"
    | "stateOwnedCompany"
    | "trust"
    | "other"
    | (string & {});
  /** What the company does. Max 1000 characters. */
  description: string;
  /** A `value` from Harbor's industries lookup for the country of incorporation, e.g. `software_publishers`. */
  industry: string;
  /** Registered address. It has no `country`. */
  register_address: Omit<OnboardingAddress, "country">;
  /** Operating address. */
  business_address: OnboardingAddress;
  /** ISO 3166-1 alpha-2 code. Default: the one of the customer. */
  phone_country_code?: string | null | undefined;
  /** Default: the one of the customer. Required when the customer has no phone number. */
  phone_number?: string | null | undefined;
  /** Business contact phone. Default: the company phone. */
  business_phone?: OnboardingPhone | null | undefined;
  /** Company website. */
  url: string;
  has_bearer_shares: boolean;
  /** Why the company registers with Harbor. */
  purpose_of_registration: "onlyReceiving" | "receiptAndPayment" | (string & {});
  /** Per month. Integer, 0 or more. */
  estimated_number_of_transactions: number;
  /** USD per month. Integer, 0 or more. Sent as a JSON number. */
  estimated_amount_of_transactions: number;
  /** ISO 3166-1 alpha-2 codes. */
  country_of_operation?: string[] | undefined;
  /** Whether the company has a relationship with other virtual asset service providers (VASPs). */
  has_vasp_relationship: boolean;
  /** Required when `has_vasp_relationship` is `true`. Max 1000 characters. */
  vasp_relationship_description?: string | null | undefined;
  source_of_funds:
    | "BUSINESS_INCOME"
    | "CAPITAL_INJECTION"
    | "BANK_LOAN_OR_OTHER_BORROWINGS"
    | "INVESTMENT_INCOME"
    | "GOVERNMENT_GRANT"
    | "OTHER"
    | (string & {});
  /** Required when `source_of_funds` is `OTHER`. Max 255 characters. */
  source_of_funds_other?: string | null | undefined;
  /** Whether the company transfers funds on behalf of its clients. */
  transfers_funds_for_clients: boolean;
  /** Explains the compliance screening program of the company. Max 1000 characters. */
  compliance_screening_explanation?: string | null | undefined;
  /** Tax or registration number, such as a VAT number or EIN. */
  tax_id: string;
}

/** One side of an identity document of an associated person. */
export interface AssociatedPersonIdentityFile {
  file_type: IdentityDocumentType;
  part: "FRONT" | "BACK" | (string & {});
  /** Country that issued the document, ISO 3166-1 alpha-2. */
  country: string;
  /**
   * Base64, ≤10 MB decoded.
   *
   * @remarks Sources disagree: the Harbor guide asks for a JPG or PNG between 100 KB and 8 MB; the API reference allows
   * 10 MB.
   */
  file: string;
}

interface AssociatedPersonBase {
  first_name: string;
  last_name: string;
  id_type: IdentityDocumentType;
  id_number: string;
  /** Date of birth, `YYYY-MM-DD`. */
  birthday: string;
  gender: "M" | "F" | (string & {});
  /** ISO 3166-1 alpha-2 code. */
  nationality: string;
  /**
   * Position in the company. Required for a `representative` and a `controller`.
   *
   * @remarks Sources disagree: the Harbor guides ask for a value from the job titles lookup, such as `director`; the
   * API reference describes free text, such as `CEO`.
   */
  position?: string | null | undefined;
  /** Required for an `applicant` and an `equity_holder`. */
  email?: string | null | undefined;
  residential_address: OnboardingAddress;
  /** Required for a `representative` and an `equity_holder`. */
  permanent_address?: OnboardingAddress | null | undefined;
  /** Required for a `representative` and an `equity_holder`. */
  phone?: OnboardingPhone | null | undefined;
  /** Percentage of the company held, 0 to 100. Required for an `equity_holder`. */
  equity?: number | null | undefined;
  /** Whether the holder controls the company. Required for an `equity_holder`. */
  has_control?: boolean | null | undefined;
  /** Whether the holder is an authorized signer. Required for an `equity_holder`. */
  is_signer?: boolean | null | undefined;
  /** When the person became a holder, `YYYY-MM-DD`. Required for an `equity_holder`. */
  relationship_established_at?: string | null | undefined;
  /** ISO 3166-1 alpha-2 code. Required for an `equity_holder`. */
  tax_jurisdiction_country?: string | null | undefined;
  /**
   * US Social Security Number: 9 digits, no hyphens. Required for an `equity_holder` with nationality `US`, ignored
   * for the other types.
   */
  ssn?: string | null | undefined;
  /** At least one. */
  identity_files: AssociatedPersonIdentityFile[];
}

/** The legal representative of the company. */
export interface RepresentativePerson extends AssociatedPersonBase {
  type: "representative";
  position: string;
  permanent_address: OnboardingAddress;
  phone: OnboardingPhone;
}

/** The person who applies for the account. */
export interface ApplicantPerson extends AssociatedPersonBase {
  type: "applicant";
  email: string;
}

/** Someone who owns more than 20% of the company or, when nobody does, the person who controls it. */
export interface EquityHolderPerson extends AssociatedPersonBase {
  type: "equity_holder";
  email: string;
  permanent_address: OnboardingAddress;
  phone: OnboardingPhone;
  equity: number;
  has_control: boolean;
  is_signer: boolean;
  relationship_established_at: string;
  tax_jurisdiction_country: string;
}

/** A senior manager. */
export interface ControllerPerson extends AssociatedPersonBase {
  type: "controller";
  position: string;
}

/** A person linked to the company. Discriminated on `type`, which decides the required fields. */
export type AssociatedPerson =
  | RepresentativePerson
  | ApplicantPerson
  | EquityHolderPerson
  | ControllerPerson;

/** Company documents of one type. */
export interface CompanyFile {
  /** Each type can appear once. */
  file_type:
    | "corporate_registration_documents"
    | "documents_of_corporate_governance_and_amendment"
    | "certificate_of_incumbency"
    | "organization_chart"
    | "proof_of_residential_address_of_the_ubo"
    | "proof_of_business_operating_address"
    | "initial_capital"
    | "income_source"
    | "business_license"
    | "executive_documents"
    | "financial_documents"
    | "compliance_documents"
    | "other_documentation"
    | (string & {});
  /** Each file: base64, ≤10 MB decoded. The Harbor guide also asks for at least 100 KB, as JPG, PNG or PDF. */
  files: string[];
}

/** Body of `businessOnboarding.start`. */
export interface StartBusinessOnboardingRequest {
  company: BusinessOnboardingCompany;
  /**
   * Exactly one `representative`, plus the other types that apply. The Harbor guide also asks for at least one
   * `applicant`.
   */
  associated_persons: AssociatedPerson[];
  /**
   * At least one. The Harbor guide requires six types: `corporate_registration_documents`,
   * `documents_of_corporate_governance_and_amendment`, `certificate_of_incumbency`, `organization_chart`,
   * `proof_of_residential_address_of_the_ubo` and `proof_of_business_operating_address`.
   */
  company_files: CompanyFile[];
}

/**
 * Body of `businessOnboarding.update`: at least one section. Each section you send replaces the stored one completely, so
 * send it in full. Send all three sections to be safe, see the remark.
 *
 * @remarks Sources disagree: the API reference marks no field inside a section as required and keeps the sections you
 * leave out; the Harbor guide says that the update replaces the whole request, so every required field must be sent again.
 */
export type UpdateBusinessOnboardingRequest = Partial<StartBusinessOnboardingRequest> &
  (
    | Pick<StartBusinessOnboardingRequest, "company">
    | Pick<StartBusinessOnboardingRequest, "associated_persons">
    | Pick<StartBusinessOnboardingRequest, "company_files">
  );

/** Something Harbor still needs for a business onboarding. */
export interface BusinessOnboardingRequirement {
  /** Code of the missing or failed requirement, e.g. `109` for proof of the operating address. */
  resultCode: number;
  description: string;
}

/** A business onboarding. */
export interface BusinessOnboarding {
  /** Starts with `onb_`. */
  id: string;
  customer_id: string;
  /** Follows from the customer type. */
  applicant: "company" | "individual" | (string & {});
  status: OnboardingStatus;
  /** Returned by `get` only, while `status` is `action_required`. */
  pending_requirements?: BusinessOnboardingRequirement[];
  /** `null` until the onboarding is submitted for verification. */
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BusinessOnboardingResponse {
  data: BusinessOnboarding;
}

/** Why an individual uses Harbor. Open union: Harbor can add values. */
export type PurposeOfUse =
  | "investmentTrading"
  | "savingsHolding"
  | "payments"
  | "salaryFunds"
  | "businessPayments"
  | "remittancesSupport"
  | "other"
  | (string & {});

/** Identity document of an individual. */
export interface IndividualIdentityDocument {
  /**
   * @remarks Sources disagree: the API reference lists `RESIDENCE_PERMIT`; the Harbor guides do not accept it for
   * individuals.
   */
  type: IdentityDocumentType;
  /** Country that issued the document, ISO 3166-1 alpha-2. */
  country: string;
  /**
   * Front image: base64, ≤10 MB decoded.
   *
   * @remarks Sources disagree: the Harbor guides ask for a JPG or PNG between 100 KB and 8 MB; the API reference gives no
   * limit for individuals.
   */
  front: string;
  /** Back image, with the same limits as `front`. Required for document types that have a back. */
  back?: string | null | undefined;
}

interface IndividualPhone {
  /**
   * ISO 3166-1 alpha-2 code of the phone number.
   *
   * @remarks Sources disagree: when the customer has no phone number, the API reference requires one for US residents at
   * every level; the Harbor guide requires one for everybody at level 2 and refuses it at level 1.
   */
  phone_country_code?: string | null | undefined;
  /** See `phone_country_code` for when it is required. */
  phone_number?: string | null | undefined;
}

/** Level 2 information that level 1 does not collect, except the address and the tax number. */
interface IndividualLevel2Details extends IndividualPhone {
  /** A value from Harbor's occupations lookup, e.g. `legislators_and_senior_officials`. */
  occupation: string;
  purpose_of_use: PurposeOfUse[];
  /** Required when `purpose_of_use` includes `other`. Max 255 characters. */
  purpose_of_use_other?: string | null | undefined;
  identity_document: IndividualIdentityDocument;
}

/** Address lines of an individual, without the country and state. */
export interface IndividualStreetAddress {
  street: string;
  /**
   * Additional address line, such as `Apt 5`.
   *
   * @remarks Sources disagree: the Harbor guide requires it and refuses an empty string; the API reference only describes
   * it as an additional line for level 2.
   */
  sub_street: string;
  city: string;
  postal_code: string;
}

/** US residents send `ssn`, everybody else sends `tax_id`. Harbor refuses the other one. */
export type IndividualTaxNumber =
  | {
      /** US Social Security Number: 9 digits, no hyphens. */
      ssn: string;
      tax_id?: null | undefined;
    }
  | {
      /** Tax number in the country of residence. */
      tax_id: string;
      ssn?: null | undefined;
    };

/** Level 1, for US residents only. Harbor refuses the level 2 fields here. */
export interface IndividualLevel1Request extends IndividualPhone {
  kyc_level: 1;
  /** ISO 3166-1 alpha-2 code. */
  nationality: string;
  residence: {
    /** `US`: level 1 does not exist in other countries. */
    country: string;
    /** Two-letter code of a US state that Harbor serves, e.g. `WA`. */
    state: string;
  };
}

/** Level 2, the full verification. */
export type IndividualLevel2Request = IndividualLevel2Details &
  IndividualTaxNumber & {
    kyc_level: 2;
    /** ISO 3166-1 alpha-2 code. */
    nationality: string;
    residence: IndividualStreetAddress & {
      /** ISO 3166-1 alpha-2 code. */
      country: string;
      /** Required in the US, as a two-letter code of a state that Harbor serves. Leave it out elsewhere. */
      state?: string | null | undefined;
    };
  };

/**
 * Body of `individualOnboarding.start` and `individualOnboarding.resubmit`. Discriminated on `kyc_level`. Level 3 is only
 * reached with `individualOnboarding.upgrade`.
 */
export type IndividualOnboardingRequest = IndividualLevel1Request | IndividualLevel2Request;

/**
 * Upgrade from level 1 to level 2: only what level 1 did not collect. Harbor refuses `kyc_level`, `residence.country` and
 * `residence.state` here. `ssn` is required because every level 1 customer lives in the US.
 */
export interface UpgradeToLevel2Request extends IndividualLevel2Details {
  residence: IndividualStreetAddress;
  /** US Social Security Number: 9 digits, no hyphens. */
  ssn: string;
  /** Only for the upgrade to level 3. Harbor refuses it here. */
  reason?: undefined;
}

/** Upgrade from level 2 to level 3. Harbor refuses the level 2 information here. */
export interface UpgradeToLevel3Request
  extends Partial<Record<Exclude<keyof UpgradeToLevel2Request, "reason">, undefined>> {
  /** Why the customer needs higher limits. Max 500 characters. */
  reason: string;
}

/**
 * Body of `individualOnboarding.upgrade`. The current level of the customer decides which one Harbor expects.
 *
 * @remarks Documented in the Harbor guides only.
 */
export type UpgradeIndividualOnboardingRequest = UpgradeToLevel2Request | UpgradeToLevel3Request;

/** Something Harbor still needs for an individual onboarding. */
export interface IndividualOnboardingRequirement {
  /**
   * Where the problem was found, e.g. `provider_error`.
   *
   * @remarks Documented in the Harbor guides only.
   */
  source?: string;
  /**
   * @remarks Documented in the Harbor guides only.
   */
  description?: string;
}

/** Where the verification of an individual stands. */
export interface IndividualOnboarding {
  /**
   * `requested` means that an upgrade to level 3 waits for review.
   *
   * @remarks Sources disagree: only the Harbor guide lists `requested`; the API reference shows `verified` for the same
   * response.
   */
  status: OnboardingStatus | "requested";
  /**
   * The approved level, 1 to 3, not the one applied for. `null` until a level is approved.
   *
   * @remarks Sources disagree: a string on the start and resubmit pages of the API reference, a number on the get page and
   * in the Harbor guides.
   */
  kyc_level: number | null;
  /**
   * The level `upgrade` accepts now. `null` during a review.
   *
   * @remarks Sources disagree: a string on the start, resubmit and upgrade pages of the API reference, a number on the get
   * page and in the Harbor guides.
   */
  next_level: number | null;
  /** Whether Harbor refuses transfers for this customer now. */
  transfers_blocked: boolean;
  /** Page where the customer answers a request for information. `null` when there is none. */
  rfi_link: string | null;
  /** Only filled while `status` is `action_required`. It can be empty then too: the document itself was rejected. */
  pending_requirements: IndividualOnboardingRequirement[];
  /**
   * When the upgrade to level 3 was requested.
   *
   * @remarks Documented in the Harbor guides only.
   */
  requested_at?: string;
}

export interface IndividualOnboardingResponse {
  data: IndividualOnboarding;
}

// ─── Bank Account Types ───────────────────────────────────────────────────────

export interface BankWidgetRequest {
  redirect_url: {
    success: string;
    failed: string;
  };
}

export interface BankWidgetResponse {
  data: {
    widget_url: string;
  };
}

export interface LinkedBankAccount {
  /** Send it as `linked_bank_account_id` when you create a transfer. */
  id: string;
  name: string;
  type: "CHECKING" | "SAVINGS" | (string & {});
  /** Last 4 digits of the account number. */
  last4_digits: string;
  /** Name of the bank. */
  institution_name: string;
  /** `CONNECTED` is the only documented value. With any other, the customer must reconnect the account. */
  connection_status: "CONNECTED" | (string & {});
  /**
   * @deprecated Harbor does not document this object. It will be removed in 2.0.0. Use `institution_name` and
   * `connection_status`.
   */
  connection?: {
    institution_name: string;
    status: "CONNECTED" | "DISCONNECTED" | "PENDING";
    is_syncing: boolean;
    last_synced_at: string;
  };
}

export interface LinkedBankAccountsResponse {
  data: LinkedBankAccount[];
}

/** Confirms that a sync was started. Unlike most responses, it has no `data`. */
export interface SyncBankAccountsResponse {
  message: string;
}

/** Confirms that a bank account or a card was unlinked. */
export interface UnlinkResponse {
  message: string;
  /** @remarks Sources disagree: a string in the schema of the API reference, always `null` in its text and the guides. */
  data: null;
}

// ─── Card Types ───────────────────────────────────────────────────────────────

export type CardStatus =
  | "pending"
  | "active"
  | "expired"
  | "disabled"
  | "restricted";

export interface CustomerCard {
  uuid: string;
  object: "customer_card";
  customer_uuid: string;
  status: CardStatus;
  last4_digits: string | null;
  card_company: string | null;
  pull_enabled: boolean;
  push_enabled: boolean;
  first_name: string | null;
  last_name: string | null;
  country_code: string | null;
  issuer_country_code: string | null;
  enabled: boolean;
  restricted: boolean;
  url: string | null;
  created_at: string;
  updated_at: string;
}

export interface BindCardRequest {
  redirect_url: {
    success: string;
    failed: string;
  };
}

// ─── Wallet Types ─────────────────────────────────────────────────────────────

export type Chain =
  | "ethereum"
  | "arbitrum"
  | "polygon"
  | "avalanche"
  | "optimism"
  | "stellar"
  | "solana";

export interface CreateWalletRequest {
  chain: Chain;
  description?: string | undefined;
  application_reference_id?: string | undefined;
  meta_data?: Record<string, unknown> | undefined;
}

/**
 * Body of `PATCH /api/v1/wallets/{uuid}`. Harbor clears a field you leave out (or set to `undefined`) to `null`, so
 * send both every time.
 */
export interface UpdateWalletRequest {
  application_reference_id?: string | null | undefined;
  description?: string | null | undefined;
  /** @deprecated Not sent. Harbor accepts `meta_data` only when the wallet is created. Will be removed in 2.0.0. */
  meta_data?: Record<string, unknown> | undefined;
}

/** Query params of `GET /api/v1/wallets`. */
export interface ListWalletsParams {
  /** Page number, starting at 1. */
  page?: number | string | undefined;
  per_page?: number | string | undefined;
}

export interface Wallet {
  uuid: string;
  chain: string;
  address: string;
  memo: string | null;
  description: string | null;
  application_reference_id: string | null;
  meta_data: Record<string, unknown> | null;
  created_at: string;
}

export interface WalletBalance {
  asset: string;
  total_amount: string;
}

export interface WalletRecord {
  id: string;
  type: "deposit" | "withdrawal";
  amount: string;
  token_symbol: string;
  from_address: string;
  to_address: string;
  tx_hash: string;
  chain: string;
  created_at: string;
}

// ─── Quote Types ──────────────────────────────────────────────────────────────

/** Open union: Harbor can add payment methods, so handle values that are not listed here. */
export type PaymentMethod =
  | "ON_CHAIN"
  | "WIRE"
  | "DOMESTIC_WIRE"
  | "FEDWIRE"
  | "ACH"
  | "ACH_PULL"
  | "DEBIT_CARD"
  | "RTP"
  | "FEDNOW"
  | "SPEI"
  | (string & {});

/** Unit of the `*_settlement_time_min` and `*_settlement_time_max` fields. Open union: Harbor can add units. */
export type SettlementTimeUnit = "MINUTES" | "DAYS" | (string & {});

/**
 * Body for `POST /api/v2/transfers/quotes`. Set either `source.amount` or `destination.amount`: sending both is
 * rejected with `422`.
 */
export interface QuoteRequest {
  source: {
    /**
     * Harbor requires it. For an off-ramp this is the sending customer's registered country: with `on_behalf_of`,
     * creating a transfer from the quote is rejected when the two do not match.
     */
    country?: string;
    /**
     * Chain of a stablecoin source. Not needed when `funding` is `"balance"`.
     *
     * @remarks Sources disagree: the API reference marks it as required for every quote; the Harbor guides ask for it
     * only when the asset is a stablecoin.
     */
    chain?: string;
    asset: string;
    /** Sent as a JSON number. Round it to the asset's precision before passing it. */
    amount?: number;
    /** Harbor requires it. */
    type?: "individual" | "business";
    /** Where the funds come from. Default `"wallet"`. `"balance"` needs `asset: "USDC"`. */
    funding?: "wallet" | "balance" | null | undefined;
    /** Off-ramp only. */
    payment_instrument?:
      | {
          /** Sending wallet. A blocked wallet is rejected with `422` (code `3113`). */
          address?: string | null | undefined;
        }
      | undefined;
  };
  destination: {
    /**
     * Country of a fiat payout.
     *
     * @remarks Sources disagree: the API reference marks it as required for every quote; the Harbor guides accept
     * `chain` instead for a stablecoin.
     */
    country?: string;
    /**
     * Chain of a stablecoin destination.
     *
     * @remarks Documented in the Harbor guides only.
     */
    chain?: string;
    asset: string;
    /** Sent as a JSON number. Round it to the asset's precision before passing it. */
    amount?: number;
    /** Harbor requires it. */
    type?: "individual" | "business";
  };
  /**
   * Your commission: a percentage, a fixed amount, or both.
   *
   * @remarks Sources disagree: the Harbor guides type both values as strings, the API reference as numbers.
   */
  commission?: {
    /** 0 to 100, so `1.05` means 1.05%. Sent as a JSON number. */
    percentage?: number;
    /** Fixed fee, 0 or more. Sent as a JSON number. Round it to the asset's precision before passing it. */
    amount?: number;
  };
  /**
   * Customer uuid (`cus_...`). Limits the quotes to that customer's payment methods and adds `customer_limits` to each
   * quote. Required when `extensions.product_tag` is `"payment_intent"`.
   */
  on_behalf_of?: string | null | undefined;
  /** Who pays the gas fee. Default `"wallet_owner"`. */
  gas_fee_payer?: "owlpay" | "wallet_owner" | undefined;
  /** Gasless off-ramp only. */
  gas_fee_pricing?: "dynamic" | null | undefined;
  extensions?:
    | {
        product_tag: "payment_intent";
        payment_intent_id: string;
      }
    | null
    | undefined;
}

export interface QuoteFee {
  /** Open union: Harbor can add fee types. `BLOCKCHAIN_NETWORK_FEE` appears on on-chain quotes. */
  type:
    | "HARBOR_FEE"
    | "COMMISSION_FEE"
    | "BLOCKCHAIN_NETWORK_FEE"
    | (string & {});
  amount: string;
  currency: string;
  charge_from: string;
  payer: string;
  /** @remarks Documented in the Harbor guides only. */
  label?: string;
  /**
   * Whether the fee is taken out of the transferred amount.
   *
   * @remarks Documented in the Harbor guides only.
   */
  is_deducted_from_amount?: boolean;
}

/**
 * Transfer limits of the customer in `on_behalf_of`, as decimal strings.
 *
 * A `*_limit` of `0` means no limit. It can be formatted as `"0"` or `"0.00"`, so compare it as a number. Check the
 * `*_limit` before you read the matching `*_remaining`.
 */
export interface CustomerLimits {
  per_transaction_limit: string;
  daily_limit: string;
  weekly_limit: string;
  monthly_limit: string;
  daily_spent: string;
  daily_remaining: string;
  weekly_spent: string;
  weekly_remaining: string;
  monthly_spent: string;
  monthly_remaining: string;
  current_remaining: string;
}

export interface QuoteItem {
  id: string;
  routing_key?: string;
  payment_method: PaymentMethod;
  /** Display name of `payment_method`. */
  payment_method_label?: string;
  chain: string | null;
  source_country: string | null;
  destination_country: string | null;
  source_amount: string;
  source_currency: string;
  destination_amount: string;
  destination_currency: string;
  /** Left out of fiat payout quotes. */
  destination_chain?: string | null;
  exchange_rate: string;
  exchange_pair: string;
  /** Left out of fiat payout quotes. */
  crypto_settlement_time_min?: number | null;
  /** Left out of fiat payout quotes. */
  crypto_settlement_time_max?: number | null;
  /** Left out of fiat payout quotes. */
  crypto_settlement_time_unit?: SettlementTimeUnit | null;
  fiat_settlement_time_min: number | null;
  fiat_settlement_time_max: number | null;
  /** Depends on the payment method: `RTP` uses `MINUTES`, for example. Read it before you show the time. */
  fiat_settlement_time_unit: SettlementTimeUnit | null;
  source_type: "individual" | "business" | null;
  destination_type: "individual" | "business" | null;
  quote_expire_date: string;
  crypto_funds_settlement_expire_date: string | null;
  fees: QuoteFee[];
  /** Only present when the quote request had `on_behalf_of`. A `*_limit` of `0` means no limit. */
  customer_limits?: CustomerLimits;
  created_at: string;
  updated_at: string;
}

/** One quote per available payment method. */
export interface QuoteResponse {
  data: QuoteItem[];
}

/** A JSON Schema (Draft 2020-12) node. Keywords that are not listed here are typed `unknown`. */
export interface JsonSchema {
  type?: string | string[];
  title?: string;
  description?: string;
  $comment?: string;
  /** Schemas of the allowed fields, by field name. */
  properties?: Record<string, JsonSchema>;
  /** Names of the fields that must be sent. */
  required?: string[];
  enum?: unknown[];
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  [keyword: string]: unknown;
}

/**
 * Response of `GET /api/v2/transfers/quotes/{id}/requirements`: the JSON Schema that the `transfers.create` body must
 * match for this quote. It is the schema itself, without a `data` envelope.
 */
export interface QuoteRequirements extends JsonSchema {
  $schema?: string;
  /** Name of the route, such as `HK_WIRE`. */
  title?: string;
  /** JSON string with `bank_title` and `mapping_version`. */
  $comment?: string;
}

// ─── Transfer Types ───────────────────────────────────────────────────────────

/**
 * Transfer status. Other values can appear, so handle a default case.
 *
 * A rejected transfer has status `reject`, while its webhook event is `transfer.status.rejected`.
 *
 * @remarks
 * Sources disagree: the Harbor guides list `pending_external` and `pending_card_binding`, the API reference does not.
 */
export type TransferStatus =
  | "pending_customer_transfer_start"
  /** @deprecated Not documented by Harbor. Will be removed in 2.0.0. */
  | "pending_customer_transfer_complete"
  | "pending_external"
  /** Debit card payouts only. */
  | "pending_card_binding"
  | "pending_harbor"
  | "on_hold"
  | "request_for_information"
  /** @deprecated Not documented by Harbor. Will be removed in 2.0.0. */
  | "pending_customer"
  | "completed"
  | "refunded"
  | "expired"
  | "cancelled"
  | "reject"
  | "error"
  | (string & {});

/**
 * Detail on top of {@link TransferStatus}. Other values can appear, so handle a default case.
 *
 * `awaiting_settlement` goes with `pending_customer_transfer_start`; `cpn_rfi` and `cpn_rfi_submitted` go with
 * `request_for_information`.
 *
 * @remarks
 * Sources disagree: the Harbor guides list the first three values. The last two are known only from the event names in
 * the API reference, which lists no values for the field itself.
 */
export type TransferSubStatus =
  | "awaiting_settlement"
  | "cpn_rfi"
  | "cpn_rfi_submitted"
  | "awaiting_customer_authorization"
  | "pending_sender_info"
  | (string & {});

export type TransferPurpose =
  | "TRANSFER_TO_OWN_ACCOUNT"
  | "FAMILY_MAINTENANCE"
  | "EDUCATION"
  | "MEDICAL_TREATMENT"
  | "HOTEL"
  | "TRAVEL"
  | "REPAYMENT_OF_LOANS"
  | "TAX_PAYMENT"
  | "PURCHASE_PROPERTY"
  | "PROPERTY_RENTAL"
  | "INSURANCE_PREMIUM"
  | "PRODUCT_INDEMNITY_INSURANCE"
  | "INSURANCE_CLAIMS"
  | "MUTUAL_FUND_INVESTMENT"
  | "INVESTMENT_SHARES"
  | "DONATIONS"
  | "SALARY"
  | "INFO_SERVICE"
  | "ADVERTISING"
  | "ROYALTY_FEES"
  | "BROKER_FEES"
  | "ADVISOR_FEES"
  | "REPRESENTATIVE_EXPENSES"
  | "CONSTRUCTION"
  | "TRANSPORTATION"
  | "EXPORTED_GOODS"
  | "DELIVERY_FEES"
  | "GENERAL_GOODS_OFFLINE";

export interface TransferFee {
  /** Other fee types can appear. */
  type: "HARBOR_FEE" | "COMMISSION_FEE" | "BLOCKCHAIN_NETWORK_FEE" | (string & {});
  amount: string;
  currency: string;
  charge_from?: string;
  payer?: string;
  /**
   * On-chain transfers only.
   * @remarks Documented in the Harbor guides only.
   */
  label?: string;
  /**
   * On-chain transfers only.
   * @remarks Documented in the Harbor guides only.
   */
  is_deducted_from_amount?: boolean;
}

export interface TransferReceipt {
  initial_asset: string;
  initial_amount: string;
  commission_fee: string;
  harbor_fee: string;
  final_asset: string;
  final_amount: string;
  exchange_rate: string;
  /**
   * @remarks Documented in the Harbor guides only.
   */
  transaction_hash: string | null;
  tracking_number?: string;
  tracking_number_status?: string | null;
}

export interface PayoutInstrument {
  bank_name?: string;
  account_holder_name?: string;
  account_number?: string;
  swift_code?: string;
  [key: string]: unknown;
}

export interface PaymentInstrument {
  address?: string;
  /**
   * Send either `address` or `wallet_uuid`, as listed by `quotes.getRequirements()`.
   *
   * @remarks Documented in the Harbor guides only.
   */
  wallet_uuid?: string | null | undefined;
  [key: string]: unknown;
}

export interface BeneficiaryInfo {
  beneficiary_name: string;
  beneficiary_dob: string;
  beneficiary_id_doc_number: string;
  beneficiary_address: {
    street: string;
    city: string;
    state_province?: string;
    postal_code?: string;
    country: string;
  };
}

export interface OnRampWireInstructions {
  account_number: string;
  routing_number: string;
  bank_name: string;
  bank_address: string;
  account_holder_name: string;
  narrative: string;
}

export interface OnChainInstructions {
  instruction_chain: string;
  instruction_address: string;
  instruction_memo: string | null;
}

export interface Transfer {
  uuid: string;
  object: "transfer";
  status: TransferStatus;
  /** `null` when not applicable. Missing from the response to `transfers.create`. */
  sub_status?: TransferSubStatus | null;
  type: "on-ramp" | "off-ramp" | "swap";
  settlement_strategy?: string;
  source_received?: boolean;
  on_behalf_of: string;
  source: {
    asset: string;
    amount: string;
    chain?: string;
    payment_instrument?: { chain?: string; address?: string };
    authorized_at?: string;
  };
  destination: {
    asset: string;
    amount: string;
    chain?: string;
    country?: string;
    /**
     * Receiving wallet address.
     * @remarks Documented in the Harbor guides only.
     */
    address?: string;
    /**
     * @remarks Documented in the Harbor guides only.
     */
    address_memo?: string | null;
    /**
     * @remarks Documented in the Harbor guides only.
     */
    beneficiary_name?: string;
    /**
     * @remarks Documented in the Harbor guides only.
     */
    beneficiary_receiving_wallet_type?: string | null;
    /**
     * @remarks Documented in the Harbor guides only.
     */
    beneficiary_institution_name?: string | null;
    payout_instrument?: PayoutInstrument;
    beneficiary_info?: BeneficiaryInfo;
    is_self_transfer?: boolean;
    transfer_purpose?: TransferPurpose;
  };
  application_transfer_uuid: string;
  transfer_instructions:
    | OnRampWireInstructions
    | OnChainInstructions
    | Record<string, unknown>;
  /**
   * Deposit account transfers only.
   * @remarks Documented in the Harbor guides only.
   */
  origin?: { customer_deposit_account_id?: string };
  /**
   * @remarks Documented in the Harbor guides only.
   */
  rfi_link?: string;
  /**
   * What Harbor needs, for a compliance RFI. `null` for a payment network RFI. Only present while the transfer is in
   * `request_for_information`.
   * @remarks Documented in the Harbor guides only.
   */
  rfi_description?: string | null;
  /**
   * The questions of a compliance RFI. Empty for a payment network RFI: read those with `transfers.getRfi`. Only present
   * while the transfer is in `request_for_information`.
   * @remarks Documented in the Harbor guides only. They show no question here, so the fields are assumed to be the same
   * as in `transfers.getRfi`.
   */
  rfi_questions?: RfiQuestion[];
  /**
   * Deadline for sending the crypto. Use this one, not the quote's deadline: it is 10 minutes earlier.
   * @remarks Documented in the Harbor guides only.
   */
  crypto_pay_in_expired_at?: string | null;
  commission: { percentage: string; amount: string };
  fees: TransferFee[];
  receipt: TransferReceipt;
  /**
   * The keys `_system`, `payment_authorization` and `cko_payment` are reserved by Harbor.
   * @remarks Sources disagree: the API reference types this as a string in responses, but as an object in requests.
   */
  meta_data: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface TransferResponse {
  data: Transfer;
}

// ─── Transfer Action Types ────────────────────────────────────────────────────

/**
 * Response `data` of `transfers.cancel`: a {@link Transfer} whose payment details can be `null` or missing. It is not
 * assignable to {@link Transfer}. `transfers.get` can return the same `null` values for a cancelled transfer.
 */
export interface CancelledTransfer extends Omit<Transfer, "status" | "source" | "receipt"> {
  status: "cancelled";
  source: Omit<Transfer["source"], "authorized_at"> & { authorized_at?: string | null };
  receipt: Omit<TransferReceipt, "transaction_hash" | "tracking_number"> & {
    /**
     * @remarks Documented in the Harbor guides only.
     */
    transaction_hash?: string | null;
    tracking_number?: string | null;
  };
}

/** A bank or debit card payment of a transfer. */
export interface TransferFiatPayment {
  id: string;
  type: "fiat";
  /** Such as `"WIRE"`. */
  payment_method: PaymentMethod;
  /** Display name, such as `"Wire Transfer"`. */
  payment_method_label: string;
  asset: string;
  /** Decimal string. */
  amount: string;
  /** Harbor only shows a wire. Check the fields before you use them for another payment method. */
  sender: {
    name: string;
    account_number: string;
    routing_number: string;
    bank_name: string;
    bank_address: string;
  };
  /** Harbor only shows a wire. Check the fields before you use them for another payment method. */
  receiver: {
    name: string;
    account_number: string;
  };
  /**
   * Details of a debit card charge. `null` for other payments.
   *
   * @remarks Sources disagree: the schema of the API reference says string, its description says card details. Harbor
   * does not document the fields.
   */
  card: Record<string, unknown> | string | null;
  narrative: string;
  /** Transaction ID from the payment rail. */
  rail_payment_id: string | null;
  /** Wires only. */
  imad: string | null;
  /** Wires only. Can still be `null` for a wire. */
  omad: string | null;
  /** ACH only. */
  ach_trace_number: string | null;
  created_at: string;
}

/** A stablecoin payment of a transfer. */
export interface TransferCryptoPayment {
  id: string;
  type: "crypto";
  /** Such as `"ON_CHAIN"`. */
  payment_method: PaymentMethod;
  /** Display name, such as `"On-chain Transfer"`. */
  payment_method_label: string;
  asset: string;
  /** Decimal string. */
  amount: string;
  sender_address: string;
  tx_hash: string;
  /**
   * @remarks Sources disagree: the API reference describes it as `null` for crypto payments, but its crypto schema and
   * example leave it out.
   */
  rail_payment_id?: null;
  created_at: string;
}

/** A payment of a transfer. Check `type` first: the other fields depend on it. */
export type TransferPayment = TransferFiatPayment | TransferCryptoPayment;

/**
 * Status of a refund. Harbor can add values, so any string is accepted: a comparison does not narrow the type,
 * TypeScript does not report a misspelled value, and an exhaustive `switch` needs a default case.
 */
export type TransferRefundStatus =
  | "pending"
  | "in_process"
  | "completed"
  | "failed"
  | "cancelled"
  | (string & {});

/**
 * A refund of a transfer. Harbor only shows a completed bank refund, so the fields that another refund may not have are
 * typed as nullable.
 */
export interface TransferRefund {
  id: number;
  /** A number, not the `uuid` of the transfer. */
  transfer_id: number;
  application_id: number;
  /** Harbor can add values, so do not treat every value other than `"full"` as partial. */
  refund_type: "full" | "partial" | (string & {});
  status: TransferRefundStatus;
  currency: string;
  /** Decimal string. */
  amount: string;
  /** Refunds in crypto only. */
  chain: string | null;
  /** Refunds in crypto only. */
  address: string | null;
  bank_name: string | null;
  bank_address: string | null;
  account_number: string | null;
  routing_number: string | null;
  account_holder_name: string | null;
  narrative: string | null;
  /** Use it, with `omad`, to trace a wire. */
  tracking_number: string | null;
  omad: string | null;
  reversal_rail_payment_id: string | null;
  reason: string | null;
  requested_at: string;
  processed_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * The EIP-3009 message that the customer's wallet signed. Every value is a string: the numbers are decimal strings, not
 * `bigint`.
 */
export interface GaslessAuthorization {
  /** The wallet that pays and signs. */
  from: string;
  to: string;
  /** In atomic units of the token. */
  value: string;
  validAfter: string;
  validBefore: string;
  nonce: string;
}

interface GaslessSigningInstructionsBase {
  transfer_uuid: string;
  /** ISO 8601 deadline for the payment. Harbor refuses broadcasts from 60 seconds before it. */
  expires_at: string;
  /** Token contract (EVM) or mint (Solana) of USDC. */
  asset: string;
  /** The deposit address. */
  pay_to: string;
  /** In atomic units of the token, so `"10000000"` is 10 USDC. */
  amount: string;
}

/** What a wallet on an EVM chain must sign. */
export interface EvmGaslessSigningInstructions extends GaslessSigningInstructionsBase {
  scheme: "eip3009";
  /** Such as `"base"`. */
  chain: string;
  /** EIP-712 typed data. Most wallet libraries call `primary_type` `primaryType`. */
  eip3009: {
    domain: {
      name: string;
      version: string;
      chainId: number;
      verifyingContract: string;
    };
    types: {
      TransferWithAuthorization: { name: string; type: string }[];
    };
    primary_type: string;
    /** Has no `from`, although `types` lists it: add the address of the customer's wallet before signing. */
    message: Omit<GaslessAuthorization, "from">;
  };
}

/** What a Solana wallet must sign: a legacy transaction with these details, signed only by the customer. */
export interface SolanaGaslessSigningInstructions extends GaslessSigningInstructionsBase {
  scheme: "svm_legacy_transaction";
  chain: "solana";
  svm: {
    /** The account that pays the gas. */
    fee_payer: string;
    mint: string;
    pay_to: string;
    /** Can be an empty string. */
    memo: string;
    /** In atomic units of the token. */
    amount: string;
    decimals: number;
    max_compute_units: number;
  };
}

/** Response `data` of `transfers.getGaslessSigningInstructions`. Check `scheme` first: it tells the two apart. */
export type GaslessSigningInstructions = EvmGaslessSigningInstructions | SolanaGaslessSigningInstructions;

/** Body of `POST /api/v2/transfers/{transfer_uuid}/gasless/broadcast` for an EVM chain. */
export interface EvmBroadcastGaslessRequest {
  /** Must be the chain of the transfer. */
  chain: string;
  authorization: GaslessAuthorization;
  /** The 65-byte EIP-712 signature, as hex. */
  signature: string;
  transaction?: undefined;
}

/** Body of `POST /api/v2/transfers/{transfer_uuid}/gasless/broadcast` for Solana. */
export interface SolanaBroadcastGaslessRequest {
  chain: "solana";
  /** The partially signed legacy transaction, as base64. */
  transaction: string;
  authorization?: undefined;
  signature?: undefined;
}

export type BroadcastGaslessRequest = EvmBroadcastGaslessRequest | SolanaBroadcastGaslessRequest;

/** The payment was broadcast (HTTP `200`). */
export interface GaslessBroadcast {
  data: {
    transfer_uuid: string;
    chain: string;
    transaction_hash: string;
  };
  message?: undefined;
}

/** The outcome is not known yet (HTTP `202`): the payment may already be on chain. Do not sign again. */
export interface PendingGaslessBroadcast {
  data: {
    transfer_uuid: string;
    chain: string;
    /** `null` when it is not known. */
    transaction_hash: string | null;
  };
  message: string;
}

/** Response of `transfers.broadcastGasless`. Only a broadcast with an unknown outcome has a `message`. */
export type BroadcastGaslessResponse = GaslessBroadcast | PendingGaslessBroadcast;

/** Minimum and maximum amounts of one on-ramp route. Same fields as {@link WithdrawalSetting}. */
export type DepositSetting = WithdrawalSetting;

/** Chain names, such as `"ethereum"` or `"base"`. */
export interface SupportedChains {
  /** For off-ramp transfers. */
  withdraw: string[];
  /** For on-ramp transfers. */
  deposit: string[];
}

export interface RtpSupport {
  routing_number: string;
  supported: boolean;
}

// ─── Webhook Types ────────────────────────────────────────────────────────────

/** Patterns accepted in `notification_types`. They never appear as the `event` of a delivered webhook. */
export type WebhookEventWildcard =
  | "*"
  | "customer.*"
  | "customer_onboarding.*"
  | "transfer.*"
  | "transfer.sub_status.*"
  | "deposit_account.*"
  | "bank_account.*"
  | "wallet.*"
  | "balance_account.*"
  | "balance.*"
  | "payment_intent.*"
  | "settlement.*"
  | "settlement_setting.*";

/** `event` of a customer webhook. Open to new `customer.` events, which carry the same payload. */
export type CustomerEventType =
  | "customer.agreement.accepted"
  | "customer.agreement.update_required"
  | "customer.kyc.verifying"
  | "customer.kyc.verified"
  | "customer.kyc.rejected"
  | "customer.kyc.declined"
  | "customer.kyc.revoked"
  | "customer.kyc_level.changed"
  | "customer.rfi.raised"
  | "customer.rfi.resolved"
  | (`customer.${string}` & {});

/** `event` of a transfer webhook. Open to new `transfer.` events, which carry the same payload. */
export type TransferEventType =
  | "transfer.deposit.created"
  | "transfer.source_received"
  | "transfer.source_authorized"
  | "transfer.status.pending_harbor"
  | "transfer.status.pending_external"
  | "transfer.status.on_hold"
  | "transfer.status.request_for_information"
  | "transfer.status.completed"
  | "transfer.status.rejected"
  | "transfer.status.expired"
  | "transfer.status.refunded"
  | "transfer.status.cancelled"
  | "transfer.sub_status.awaiting_settlement"
  | "transfer.sub_status.cpn_rfi"
  | "transfer.sub_status.cpn_rfi_submitted"
  | "transfer.sub_status.pending_sender_info"
  | "transfer.sub_status.awaiting_customer_authorization"
  | (`transfer.${string}` & {});

/*
 * Where the event names come from:
 * - API reference only: customer.agreement.update_required, transfer.source_received, transfer.source_authorized,
 *   transfer.status.pending_external, transfer.status.cancelled, transfer.sub_status.pending_sender_info,
 *   transfer.sub_status.awaiting_customer_authorization, and every balance_account, balance, payment_intent, settlement
 *   and settlement_setting event, with their wildcards.
 * - Harbor guides only: customer_onboarding.rejected, which is retired.
 * - Both: all the others.
 */
/** Event names and wildcards for `notification_types`. Any other string is accepted too. */
export type WebhookEventType =
  | WebhookEventWildcard
  | CustomerEventType
  | "customer_onboarding.submitted"
  | "customer_onboarding.action_required"
  | "customer_onboarding.verified"
  | "customer_onboarding.declined"
  | "customer_onboarding.failed"
  /** @deprecated Retired by Harbor and never sent. Use `customer_onboarding.declined` and `.action_required`. */
  | "customer_onboarding.rejected"
  | TransferEventType
  | "deposit_account.activated"
  | "deposit_account.failed"
  | "deposit_account.disabled"
  | "bank_account.micro_deposit.received"
  | "wallet.balance.updated"
  | "balance_account.activated"
  | "balance_account.unavailable"
  | "balance.topped_up"
  | "balance.refunded"
  | "balance.returned"
  | "balance.debited"
  | "balance.crypto_deposit.updated"
  | "payment_intent.status.pending_harbor"
  | "payment_intent.status.on_hold"
  | "payment_intent.status.request_for_information"
  | "payment_intent.status.completed"
  | "payment_intent.status.expired"
  | "payment_intent.status.pending_broadcast_confirmation"
  | "payment_intent.status.reject"
  | "settlement.status.held"
  | "settlement.status.completed"
  | "settlement.status.rejected"
  | "settlement.status.failed"
  | "settlement_setting.disabled"
  | (string & {});

/** Body of a `customer.*` webhook: the {@link Customer} fields plus `event` and `kyc_level`. */
export interface CustomerWebhookEvent extends Omit<Customer, "agreement_link"> {
  event: CustomerEventType;
  /** Can be `null`, unlike {@link Customer.agreement_link}: Harbor's example shows that for a signed agreement. */
  agreement_link?: string | null;
  /**
   * Individuals only. Can still be `null` on `customer.kyc.verified`: the level then follows in
   * `customer.kyc_level.changed`.
   * @remarks Documented in the Harbor guides only.
   */
  kyc_level?: number | null;
}

/**
 * Body of a `transfer.*` webhook: the {@link Transfer} fields plus `event`.
 *
 * `on_behalf_of` and `fees` are optional here because Harbor's example payload has neither.
 */
export interface TransferWebhookEvent extends Omit<Transfer, "on_behalf_of" | "fees"> {
  event: TransferEventType;
  on_behalf_of?: string;
  fees?: TransferFee[];
}

/** Body of a `bank_account.micro_deposit.received` webhook. It has no `uuid`. */
export interface MicroDepositReceivedEvent {
  object: "bank_test_deposit";
  event: "bank_account.micro_deposit.received";
  account_number: string;
  /** Decimal string, e.g. `"0.24"`. */
  amount: string;
  currency: string;
  description: string | null;
  received_at: string | null;
  crb_ach_transaction_id: number | null;
  customer_id: string | null;
}

/** Any webhook whose payload Harbor does not document. Check the fields before you use them. */
export interface UnknownWebhookEvent {
  event: string;
  [field: string]: unknown;
}

/*
 * No payload is documented for these events, so they arrive as UnknownWebhookEvent: customer_onboarding.*,
 * deposit_account.*, wallet.balance.updated, balance_account.*, balance.*, payment_intent.*, settlement.* and
 * settlement_setting.*. Each gets its own member once Harbor documents its payload.
 */
/**
 * Body of a webhook. There is no envelope: the resource's fields sit at the top level, next to `event`.
 *
 * Comparing `event` does not rule out {@link UnknownWebhookEvent}. Narrow with `isCustomerEvent`, `isTransferEvent` or
 * `isWebhookEvent` instead.
 */
export type WebhookEvent =
  | CustomerWebhookEvent
  | TransferWebhookEvent
  | MicroDepositReceivedEvent
  | UnknownWebhookEvent;

/** The {@link WebhookEvent} member that carries the event `Name`. */
export type WebhookEventOf<Name extends string> = Name extends CustomerEventType
  ? CustomerWebhookEvent & { event: Name }
  : Name extends TransferEventType
    ? TransferWebhookEvent & { event: Name }
    : Name extends MicroDepositReceivedEvent["event"]
      ? MicroDepositReceivedEvent
      : UnknownWebhookEvent & { event: Name };

export interface WebhookSubscription {
  /**
   * @remarks Documented in the Harbor guides only.
   */
  id?: number;
  uuid: string;
  name: string;
  endpoint: string;
  enabled: boolean;
  notification_types: string[];
  /** Set by OwlPay only. When `true`, nothing is delivered to this subscription. */
  restricted: boolean;
  /**
   * Secret for `verifyWebhookSignature` and `parseWebhookEvent`. Returned by `webhooks.create`: store it then, and never
   * log it.
   * @remarks Documented in the Harbor guides only.
   */
  callback_secret?: string;
  created_at: string;
  updated_at: string;
}

export interface CreateSubscriptionRequest {
  /** Not documented on create, where Harbor assigns the name itself. Rename with `webhooks.update`. */
  name?: string | undefined;
  /** Public HTTPS URL that answers POST requests with a 2xx. */
  endpoint: string;
  /**
   * Event names or wildcards. Leave it out to receive everything (`["*"]`).
   * @remarks Sources disagree: optional in the API reference, required in the Harbor guides.
   */
  notification_types?: WebhookEventType[] | undefined;
}

/** Body of `PUT /api/v1/notifications/subscriptions/{uuid}`. Harbor needs both fields every time. */
export interface UpdateSubscriptionRequest {
  /** Max 255 characters. */
  name: string;
  enabled: boolean;
}

/** Query parameters for `GET /api/v1/notifications/subscriptions`. */
export interface ListSubscriptionsParams {
  /**
   * Page number, starting at 1. Page size is set by the server.
   * @remarks Documented in the Harbor guides only.
   */
  page?: number | undefined;
}

/** One page of webhook subscriptions. "Simple" pagination: no `meta.last_page` or `meta.total`. */
export interface WebhookSubscriptionPage extends Paginated<WebhookSubscription> {
  links: PageLinks & { last: string | null };
  meta: PageMeta & { path: string; current_page_url?: string };
}

// ─── Faucet Types ─────────────────────────────────────────────────────────────

export type FaucetCurrency = "USDC" | "USDT";

/** Body of `faucet.claim`. */
export interface ClaimFaucetRequest {
  /** `USDT` is only available on `ethereum`. */
  currency: FaucetCurrency;
  /** `ethereum`, `polygon`, `arbitrum`, `avalanche`, `optimism`, `base`, `solana` or `stellar` (all testnets). */
  chain: string;
  address: string;
  /** Decimal string from `0.01` to `500.00`, with at most 2 decimals. */
  amount: string;
  /** Memo, only for a shared or custodial address that needs one. */
  address_tag?: string | undefined;
}

/** Response of `faucet.claim`. Harbor sends these fields at the top level, without `data`. */
export interface ClaimFaucetResponse {
  chain: string;
  currency: FaucetCurrency;
  address: string;
  amount: string;
  daily_used: string;
  daily_remaining: string;
  daily_limit: string;
  /** Tracks the payout. On EVM chains it is the transaction hash. */
  reference_id: string;
}

/** Body of the deprecated `faucet.claimUsdc`. */
export interface FaucetRequest {
  chain: string;
  address: string;
  amount: string;
  /** Memo, only for a shared or custodial address that needs one. */
  address_tag?: string | undefined;
}

/** Response of the deprecated `faucet.claimUsdc`. Harbor sends these fields at the top level, without `data`. */
export interface FaucetResponse {
  chain: string;
  address: string;
  amount: string;
  daily_used: string;
  daily_remaining: string;
  daily_limit: string;
  circle_payout_id: string;
}

// ─── Transfer Request ─────────────────────────────────────────────────────────

/** Beneficiary details sent in {@link CreateTransferRequest}. */
export interface CreateTransferBeneficiaryInfo
  extends Omit<BeneficiaryInfo, "beneficiary_address"> {
  beneficiary_address: Omit<BeneficiaryInfo["beneficiary_address"], "city"> & {
    /** Not required on every route: check `quotes.getRequirements()`. */
    city?: string;
  };
}

/**
 * Body for `POST /api/v2/transfers`. The fields to send depend on the quote: read them from
 * `quotes.getRequirements()`. Fields that the quote does not list are rejected with `422` (code `2005`).
 */
export interface CreateTransferRequest {
  quote_id: string;
  on_behalf_of: string;
  application_transfer_uuid: string;
  source?: {
    payment_instrument?: PaymentInstrument;
  };
  /** Harbor requires it. */
  destination?: {
    payout_instrument?: PayoutInstrument;
    beneficiary_info?: CreateTransferBeneficiaryInfo;
    is_self_transfer?: boolean;
    transfer_purpose?: TransferPurpose;
    /** Type of the wallet that receives an on-ramp. */
    beneficiary_receiving_wallet_type?: string | undefined;
    /** Institution that holds the wallet that receives an on-ramp. */
    beneficiary_institution_name?: string | undefined;
    /**
     * Optional payment reference for the payout, such as an invoice number. Not an identifier: never derive
     * `application_transfer_uuid` from it.
     *
     * Send only if `quotes.getRequirements()` lists `destination.properties.payment_reference` for this quote, and
     * check the length and pattern there: they vary per route. Unlisted fields are rejected with `422` (code `2005`).
     *
     * @remarks Documented in the Harbor guides only.
     */
    payment_reference?: string;
  };
  recipient_id?: string | undefined;
  compliance_document_ids?: string[] | undefined;
  /**
   * Off-ramp and swap only. Blockchain address that pre-fills the refund address if the transfer fails later. It never
   * triggers a refund by itself.
   */
  refund_address?: string | undefined;
  /** Where to send the customer after they bind a debit card for the payout. */
  card_binding?:
    | {
        success_url: string;
        failure_url: string;
      }
    | undefined;
  meta_data?: Record<string, unknown> | undefined;
}

/** Query parameters for `GET /api/v2/transfers`. Undefined values are not sent. The page size is fixed. */
export interface ListTransfersParams {
  /**
   * @remarks Sources disagree: the API reference filter does not list every status that the Harbor guides define (such
   * as `pending_external`).
   */
  status?: TransferStatus | undefined;
  type?: "on-ramp" | "off-ramp" | "swap" | undefined;
  /** Transfers created on or after this date (`YYYY-MM-DD`). */
  created_from?: string | undefined;
  /** Transfers created on or before this date (`YYYY-MM-DD`). */
  created_to?: string | undefined;
  /**
   * Exact match. Use it after a timeout to check whether a create was accepted: an empty list means no such transfer.
   */
  application_transfer_uuid?: string | undefined;
  /** Customer uuid (`cus_...`). A customer that is not yours returns an empty list. */
  on_behalf_of?: string | undefined;
  /** Page number, starting at 1. */
  page?: number | undefined;
}

// ─── Withdrawal Settings ──────────────────────────────────────────────────────

export interface WithdrawalSetting {
  source_currency: string;
  destination_country: string;
  destination_currency: string;
  source_type: "individual" | "business";
  destination_type: "individual" | "business";
  source_amount: {
    currency: string;
    min: number;
    max: number;
  };
  destination_amount: {
    currency: string;
    min: number;
    max: number;
  };
}

// ─── Commission Types ─────────────────────────────────────────────────────────

/**
 * Commission input, usable as `QuoteRequest.commission`. Responses return commissions as decimal strings instead.
 *
 * @remarks Sources disagree: the Harbor guides type both values as strings, the API reference as numbers.
 */
export interface CommissionConfig {
  /** 0 to 100, so `1.05` means 1.05%. Sent as a JSON number. */
  percentage: number;
  /** Fixed fee, 0 or more. Sent as a JSON number. Round it to the asset's precision before passing it. */
  amount: number;
}

// ─── Lookups, Recipients and Application Types ────────────────────────────────

/** One option of a lookup list. Send the `value`, not the `label`. */
export interface LookupOption {
  value: string;
  label: string;
}

export interface SupportedSourceCountries {
  /** ISO 3166-1 alpha-2 codes accepted as the source country of an off-ramp. */
  withdraw: string[];
}

export interface CountrySubdivision {
  /** Code without the country prefix, such as `CA`. */
  code: string;
  name: string;
  /** Such as `State` or `Province`. */
  type: string;
}

export interface AcceptedIdentityDocument {
  /** `RESIDENCE_PERMIT` is for the associated persons of a business only. Harbor can add types. */
  type: "PASSPORT" | "NATIONAL_ID" | "DRIVER_LICENCE" | "RESIDENCE_PERMIT" | (string & {});
  /** Images to send. For the associated persons of a business, Harbor rejects parts that are not listed here. */
  required_parts: ("FRONT" | "BACK" | (string & {}))[];
  back_required: boolean;
}

/**
 * Payout details of a recipient: a flat map of `destination.*` paths, not a nested object. The paths depend on the
 * payout method: read them from `quotes.getRequirements()`. Any `destination.*` path is accepted here; the named ones
 * are the most common.
 */
export interface RecipientPayload {
  "destination.beneficiary_info.beneficiary_name"?: string | undefined;
  "destination.beneficiary_info.beneficiary_address.street"?: string | undefined;
  "destination.beneficiary_info.beneficiary_address.city"?: string | undefined;
  "destination.beneficiary_info.beneficiary_address.state_province"?: string | undefined;
  "destination.beneficiary_info.beneficiary_address.postal_code"?: string | undefined;
  /** ISO 3166-1 alpha-2 country code. */
  "destination.beneficiary_info.beneficiary_address.country"?: string | undefined;
  "destination.payout_instrument.account_holder_name"?: string | undefined;
  "destination.payout_instrument.bank_name"?: string | undefined;
  /** For SEPA, the IBAN. */
  "destination.payout_instrument.account_number"?: string | undefined;
  "destination.payout_instrument.swift_code"?: string | undefined;
  /** Blockchain address, for a payout to a wallet. */
  "destination.payout_instrument.address"?: string | undefined;
  "destination.payout_instrument.address_memo"?: string | undefined;
  "destination.transfer_purpose"?: TransferPurpose | (string & {}) | undefined;
  /** `true` when the customer pays themselves, `false` when they pay someone else. */
  "destination.is_self_transfer"?: boolean | undefined;
  [path: `destination.${string}`]: unknown;
}

/** A saved payout destination that belongs to the application. */
export interface Recipient {
  object: "recipient";
  uuid: string;
  /**
   * Returned by `recipients.get()` only. Always `null` for a recipient of the application.
   * @remarks Sources disagree: a string in the schema of the API reference, `null` in its example.
   */
  customer_uuid?: string | null;
  name: string;
  payload: RecipientPayload;
  created_at: string;
  updated_at: string;
}

/** Body for `POST /api/v1/applications/recipients`. */
export interface CreateRecipientRequest {
  /** Max 255 characters. Must be unique within your application. */
  name: string;
  payload: RecipientPayload;
}

/** Body for `PUT /api/v1/applications/recipients/{uuid}`. Leave out a field to keep its saved value. */
export interface UpdateRecipientRequest {
  /** Max 255 characters. Harbor accepts `null` but does not document its effect. */
  name?: string | null | undefined;
  /**
   * Replaces the saved payload in full. Harbor accepts `null` but does not document its effect.
   *
   * @remarks Sources disagree: the recipients guide says to leave it out to change only the name, the API reference says
   * to send the complete set of fields every time.
   */
  payload?: RecipientPayload | null | undefined;
}

/** Query parameters for `GET /api/v1/applications/recipients`. */
export interface ListRecipientsParams {
  /**
   * Page number, starting at 1.
   * @remarks Documented in the Harbor guides only.
   */
  page?: number | undefined;
}

/** Response of `DELETE /api/v1/applications/recipients/{uuid}`. */
export interface DeleteRecipientResponse {
  message: string;
  /** @remarks Sources disagree: a string in the schema of the API reference, `null` in its example. */
  data: null;
}

/** The application that an API key belongs to. */
export interface ApplicationInfo {
  uuid: string;
  name: string;
  is_active: boolean;
  is_fee_configured: boolean;
  created_at: string;
  updated_at: string;
}

// ─── Deposit Account Types ────────────────────────────────────────────────────

/** Chains a deposit account can send USDC to. */
export type DepositAccountChain = Chain | "base" | "arc";

/** Deposit account status. `disabled` is final. Other values can appear, so handle a default case. */
export type DepositAccountStatus = "provisioning" | "active" | "disabled" | "failed" | (string & {});

export type BeneficiaryReceivingWalletType = "custodial" | "non_custodial" | "exchange" | "other";

/** Identity details of the beneficiary of a deposit account. */
export interface DepositAccountBeneficiaryInfo {
  /** Full name. Max 255 characters. */
  beneficiary_name: string;
  /** `YYYY-MM-DD`. */
  beneficiary_dob: string;
  /** Max 255 characters. */
  beneficiary_id_doc_number: string;
  beneficiary_address: {
    street: string;
    city: string;
    /** Required for countries that have ISO 3166-2 subdivisions. */
    state_province?: string | null | undefined;
    postal_code: string;
    /** ISO 3166-1 alpha-2 code. */
    country: string;
  };
}

/** Where a deposit account sends the USDC: a Harbor wallet, or an address on a chain. */
export type DepositAccountTarget =
  | {
      type: "wallet";
      /** An existing Harbor wallet. */
      wallet_uuid: string;
      /** Memo or destination tag. Max 255 characters. */
      memo?: string | null | undefined;
    }
  | {
      type: "external_address";
      chain: DepositAccountChain;
      /** Harbor checks it against `chain`. */
      address: string;
      /** Memo or destination tag. Max 255 characters. */
      memo?: string | null | undefined;
    };

/**
 * `destination` of {@link CreateDepositAccountRequest}.
 *
 * With `transfer_purpose: "TRANSFER_TO_OWN_ACCOUNT"` the beneficiary is the customer: Harbor fills in the beneficiary
 * from the verified KYC data and rejects a request that has `beneficiary_info`. Every other purpose needs
 * `beneficiary_info` and `is_self_transfer`.
 */
export type CreateDepositAccountDestination = DepositAccountTarget & {
  /** Default and only value: `"USDC"`. */
  asset?: "USDC" | undefined;
  beneficiary_receiving_wallet_type: BeneficiaryReceivingWalletType;
  /** Institution that holds the receiving wallet. Max 255 characters. */
  beneficiary_institution_name: string;
} & (
    | {
        transfer_purpose: "TRANSFER_TO_OWN_ACCOUNT";
        /**
         * Harbor always sets it to `true` for this purpose.
         *
         * @remarks Sources disagree: the API reference marks it as required, but describes it as optional for this
         * purpose.
         */
        is_self_transfer?: true | undefined;
        /**
         * Must not be sent for this purpose.
         *
         * @remarks Sources disagree: the API reference marks it as required, but its description and the Harbor guides
         * say that it is rejected for this purpose.
         */
        beneficiary_info?: undefined;
      }
    | {
        transfer_purpose: Exclude<TransferPurpose, "TRANSFER_TO_OWN_ACCOUNT">;
        is_self_transfer: boolean;
        beneficiary_info: DepositAccountBeneficiaryInfo;
      }
  );

/** Your commission on each deposit. A field you leave out counts as zero. */
export interface DepositAccountCommissionInput {
  /** 0 to 100, so `1.5` means 1.5%. Sent as a JSON number. */
  percentage?: number | null | undefined;
  /**
   * Fixed fee per deposit in the deposit currency, 0 or more. Sent as a JSON number. Round it to the currency's
   * precision before passing it.
   */
  amount?: number | null | undefined;
}

/** Body of `POST /api/v1/customers/{customer_uuid}/deposit_accounts`. */
export interface CreateDepositAccountRequest {
  /**
   * ISO 3166-1 alpha-2 country of the customer, used to check eligibility. Default `"US"`. It does not decide where the
   * bank account is opened: see `deposit_instructions.bank_country`.
   *
   * @remarks Sources disagree: the API reference marks it as required, but describes a default.
   */
  source_country?: string | undefined;
  destination: CreateDepositAccountDestination;
  /** Your own reference. Max 255 characters. */
  application_reference_id?: string | null | undefined;
  /** Default: no commission. */
  commission?: DepositAccountCommissionInput | undefined;
}

/**
 * `destination` of {@link UpdateDepositAccountRequest}.
 *
 * @remarks Sources disagree: the API reference lists only `type`, `wallet_uuid`, `chain`, `address` and `memo`, but
 * describes the "same shape as on creation"; the example in the Harbor guides sends the other fields too. Neither says
 * what happens to a field you leave out.
 */
export type UpdateDepositAccountDestination = DepositAccountTarget & {
  asset?: "USDC" | undefined;
  transfer_purpose?: TransferPurpose | undefined;
  is_self_transfer?: boolean | undefined;
  beneficiary_receiving_wallet_type?: BeneficiaryReceivingWalletType | undefined;
  beneficiary_institution_name?: string | undefined;
  /** Must not be sent with `transfer_purpose: "TRANSFER_TO_OWN_ACCOUNT"`. */
  beneficiary_info?: DepositAccountBeneficiaryInfo | undefined;
};

interface DepositAccountChanges {
  /** New destination for later deposits. */
  destination: UpdateDepositAccountDestination;
  /** Closes the account. This cannot be undone. */
  status: "disabled";
  /** Replaces the whole commission: a field you leave out is reset to zero. */
  commission: DepositAccountCommissionInput;
}

/** Body of `PATCH /api/v1/deposit_accounts/{uuid}`. Send at least one field. */
export type UpdateDepositAccountRequest = {
  [K in keyof DepositAccountChanges]: Pick<DepositAccountChanges, K> & {
    [Other in Exclude<keyof DepositAccountChanges, K>]?: DepositAccountChanges[Other] | undefined;
  };
}[keyof DepositAccountChanges];

/** Bank details for the payer. */
export interface DepositInstructions {
  account_number: string;
  routing_number: string;
  bank_name: string;
  /** ISO 3166-1 alpha-2 country of the receiving bank. */
  bank_country: string;
  bank_address: string;
  account_holder_name: string;
}

/** An account that receives bank transfers for a customer and sends the money on as USDC. */
export interface DepositAccount {
  id: string;
  object: "customer_deposit_account";
  customer_id: string;
  source_country: string;
  status: DepositAccountStatus;
  destination: {
    type: DepositAccountTarget["type"];
    asset: string;
    chain: string;
    address: string;
    memo: string | null;
    /** @remarks Sources disagree: the API reference names it in the description of `destination`, not in its fields or examples. */
    wallet_uuid?: string | null;
    beneficiary_info: DepositAccountBeneficiaryInfo;
    transfer_purpose: TransferPurpose;
    is_self_transfer: boolean;
    beneficiary_receiving_wallet_type: BeneficiaryReceivingWalletType;
    beneficiary_institution_name: string;
  };
  /** `null` until `status` is `active`. */
  deposit_instructions: DepositInstructions | null;
  /** JSON numbers, unlike the commission of a {@link Transfer}. */
  commission: {
    percentage: number;
    /** Fixed fee in USD. */
    amount: number;
  };
  application_reference_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Query parameters of `GET /api/v1/customers/{customer_uuid}/deposit_accounts`. */
export interface ListDepositAccountsParams {
  /**
   * Page number, starting at 1.
   *
   * @remarks Sources disagree: the API reference lists it as a body field of this GET request. The SDK sends it as a
   * query parameter, like `per_page`.
   */
  page?: number | undefined;
  /** Default 15. */
  per_page?: number | undefined;
}

/** Body of `POST /api/v1/deposit_accounts/{uuid}/simulate_payment`. */
export interface SimulateDepositAccountPaymentRequest {
  /** More than 0. Sent as a JSON number. An `ACH_PUSH` below 1.00 is treated as a micro-deposit. */
  amount: number;
  /** `WIRE` is an older name for `DOMESTIC_WIRE`. */
  method?: "DOMESTIC_WIRE" | "ACH_PUSH" | "WIRE" | null | undefined;
  /** Max 255 characters. */
  sender_name?: string | null | undefined;
}

export interface SimulatedDepositAccountPayment {
  simulated: boolean;
  rail_payment_id: string;
  method: string;
  /** `micro_deposit` creates no transfer: Harbor sends `bank_account.micro_deposit.received` instead. */
  classified_as: "deposit" | "micro_deposit" | (string & {});
}

// ─── Balance Account Types ────────────────────────────────────────────────────

/** Body of `POST /api/v2/customers/{customer_uuid}/balance_account`. */
export interface RequestBalanceAccountRequest {
  /** Fee on every top-up, applied when the account opens. Default: `5.00` plus 0 basis points. */
  topup_fee?:
    | {
        /** Fixed fee in USD: a decimal string with at most 2 decimals, such as `"5.00"`. */
        fixed: string;
        /** Percentage fee in basis points, 0 to 10000. */
        bps: number;
      }
    | null
    | undefined;
}

/** An open balance account. Amounts are USD decimal strings. */
export interface ActiveBalanceAccount {
  status: "active";
  unavailable_reason: null;
  account_number: string;
  /** ABA routing number. */
  routing_number: string;
  bank_name: string;
  bank_address: string;
  /** Legal name or company name of the customer. */
  account_holder_name: string;
  /** Charged on every top-up. */
  topup_fee: {
    fixed: string;
    /** Basis points. */
    bps: number;
  };
  balance: {
    current: string;
    /** Held by transfers in progress. */
    reserved: string;
    /** `current` minus `reserved`. */
    spendable: string;
  };
  activated_at: string;
}

/** `not_requested`: call `balanceAccounts.request` first. `provisioning`: requested, but not open yet. */
export interface PendingBalanceAccount {
  status: "not_requested" | "provisioning";
  unavailable_reason: null;
}

/** An account that cannot be opened. */
export interface UnavailableBalanceAccount {
  status: "unavailable";
  unavailable_reason: "application_not_enabled" | "country_not_eligible" | "onboarding_failed" | (string & {});
}

/**
 * The USD balance account of a customer. Check `status` first: the bank details, top-up fee and balance exist only when
 * it is `"active"`. Harbor can add statuses, so handle a default case.
 */
export type BalanceAccount = ActiveBalanceAccount | PendingBalanceAccount | UnavailableBalanceAccount;

/** Query parameters of the balance account lists, which use cursors instead of page numbers. */
export interface BalanceAccountListParams {
  /** `next_cursor` of the previous page. Leave it out for the first page. */
  cursor?: string | null | undefined;
  /** Page size, 1 to 100. Default 20. */
  limit?: number | undefined;
}

export interface BalanceAccountTransaction {
  id: string;
  group_id: string;
  /** Harbor shows these two values but does not list them all. */
  type: "hold" | "topup" | (string & {});
  /** Harbor shows these two values but does not list them all. */
  kind: "hold" | "topup" | (string & {});
  /** Signed decimal string: money in is positive; fees, holds and debits are negative. */
  amount: string;
  balance_after: string;
  /** Such as `"domestic_wire"`. */
  rail: string | null;
  counterparty_name: string | null;
  /** Set when the entry belongs to a transfer paid from the balance. */
  transfer_uuid: string | null;
  created_at: string;
}

export interface BalanceAccountDepositAddress {
  family: "evm" | "solana" | (string & {});
  address: string;
  /** Chains on which the address accepts USDC. */
  chains: string[];
}

/** Response of `balanceAccounts.getDepositAddresses`. */
export interface BalanceAccountDepositAddresses {
  /** Empty until the account is active and the addresses are assigned. */
  data: BalanceAccountDepositAddress[];
  /** Smallest deposit in USD, as a decimal string. A smaller deposit is not added to the balance. */
  minimum: string;
}

export interface BalanceAccountCryptoDeposit {
  id: string;
  chain: string;
  tx_hash: string;
  log_index: number;
  token: string;
  /** USD decimal string, before the top-up fee. */
  amount: string;
  from_address: string;
  /** `credited` means that the top-up is in the balance. Harbor does not list the other values. */
  status: "credited" | (string & {});
  /** Harbor only shows a credited deposit, so expect `null` before that. */
  group_id: string | null;
  detected_at: string;
  /** Harbor only shows a credited deposit, so expect `null` before that. */
  credited_at: string | null;
}

/** Body of `POST /api/v2/customers/{customer_uuid}/balance_account/simulate_payment`. */
export interface SimulateBalanceAccountPaymentRequest {
  /** Amount in USD, more than 0. Sent as a JSON number. */
  amount: number;
  /** Default `"DOMESTIC_WIRE"`. */
  method?: "DOMESTIC_WIRE" | "ACH_PUSH" | undefined;
  /** Default: the account holder. A transfer in any other name is refused. */
  sender_name?: string | undefined;
}

export interface SimulatedBalanceAccountPayment {
  simulated: boolean;
  rail_payment_id: string;
  method: string;
  classified_as: "topup" | "refused" | (string & {});
  /** Such as `"usd_account_not_own_name"`. `null` when the payment was not refused. */
  refused_reason: string | null;
}

// ─── Pagination ───────────────────────────────────────────────────────────────

/** Top-level `links` of a page-numbered list response. */
export interface PageLinks {
  first: string | null;
  /** Absent with "simple" pagination (no total count). */
  last?: string | null;
  prev: string | null;
  /** URL of the next page; `null` on the last page. */
  next: string | null;
}

/** One entry of `meta.links` (pager buttons). */
export interface PageMetaLink {
  url: string | null;
  label: string;
  active: boolean;
}

/** `meta` of a page-numbered list response. Page size is set by the server: read `per_page`. */
export interface PageMeta {
  current_page: number;
  /** `null` on an empty page. */
  from: number | null;
  /** `null` on an empty page. */
  to: number | null;
  per_page: number;
  path?: string;
  /** Absent with "simple" pagination. */
  last_page?: number | null;
  /** Absent with "simple" pagination. */
  total?: number | null;
  links?: PageMetaLink[];
}

/**
 * One page of a page-numbered list endpoint (`?page=N`). Covers both full pagination
 * (`meta.last_page`, `meta.total`, `links.last`) and "simple" pagination (those omitted).
 */
export interface Paginated<T> {
  data: T[];
  links: PageLinks;
  meta: PageMeta;
}

/**
 * Older, looser page type. Prefer {@link Paginated}, which always has `links` and `meta` and is assignable to this.
 */
export interface PaginatedResponse<T> {
  data: T[];
  links?: {
    first: string | null;
    last?: string | null;
    prev: string | null;
    next: string | null;
  };
  meta?: {
    current_page: number;
    per_page: number;
    from: number | null;
    to: number | null;
    path?: string;
    last_page?: number | null;
    total?: number | null;
    links?: PageMetaLink[];
  };
}
