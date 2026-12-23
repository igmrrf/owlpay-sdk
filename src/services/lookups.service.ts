import type {
  AcceptedIdentityDocument,
  CountrySubdivision,
  LookupOption,
  SupportedSourceCountries,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';

/**
 * Lists of values that Harbor accepts. They change over time, so read them instead of hard-coding the values.
 * `country` is always an ISO 3166-1 alpha-2 code, in upper or lower case.
 */
export class LookupsService {
  constructor(private client: OwlPayClient) {}

  /** List the countries an off-ramp payment can come from. Send one as `source.country` in a quote. */
  getSupportedSourceCountries(): Promise<{ data: SupportedSourceCountries }> {
    return this.client.get<{ data: SupportedSourceCountries }>('/api/v1/countries/supported_source_countries');
  }

  /**
   * List every ISO 3166-2 subdivision (state, province, county, ...) of a country.
   * For graded individual onboarding, use {@link getIndividualSubdivisions}, which is narrower.
   */
  getSubdivisions(country: string): Promise<{ data: CountrySubdivision[] }> {
    return this.client.get<{ data: CountrySubdivision[] }>(
      `/api/v1/countries/${encodeURIComponent(country)}/subdivisions`,
    );
  }

  /**
   * List the industries for business onboarding. Each country has its own list, so pass the country of incorporation.
   * Empty when Harbor has no data for the country.
   */
  getIndustries(country: string): Promise<{ data: LookupOption[] }> {
    return this.client.get<{ data: LookupOption[] }>(`/api/v1/countries/${encodeURIComponent(country)}/industries`);
  }

  /**
   * List the identity documents accepted for the associated persons of a business, and the images each one needs.
   * Empty when Harbor has no data for the country. For individuals, use {@link getIndividualIdentityDocuments}.
   */
  getIdentityDocuments(country: string): Promise<{ data: AcceptedIdentityDocument[] }> {
    return this.client.get<{ data: AcceptedIdentityDocument[] }>(
      `/api/v1/countries/${encodeURIComponent(country)}/identity_documents`,
    );
  }

  /**
   * List the job titles for the associated persons of a business.
   *
   * @remarks
   * Documented in the Harbor guides only. The guide lists each `value` and `label` but shows no response body, so the
   * `data` envelope is assumed from the other lookups.
   */
  getJobTitles(): Promise<{ data: LookupOption[] }> {
    return this.client.get<{ data: LookupOption[] }>('/api/v1/job-titles');
  }

  /** List the occupations for individual onboarding. The list is the same for every country. */
  getOccupations(): Promise<{ data: LookupOption[] }> {
    return this.client.get<{ data: LookupOption[] }>('/api/v2/customers/individual/occupations');
  }

  /**
   * List the subdivisions where Harbor can verify an individual. Graded individual onboarding rejects any other
   * `residence.state`. Empty when Harbor has no data for the country: leave `residence.state` out then.
   */
  getIndividualSubdivisions(country: string): Promise<{ data: CountrySubdivision[] }> {
    return this.client.get<{ data: CountrySubdivision[] }>(
      `/api/v2/customers/individual/countries/${encodeURIComponent(country)}/subdivisions`,
    );
  }

  /**
   * List the identity documents an individual can submit, and the images each one needs.
   * Empty when Harbor has no data for the country.
   */
  getIndividualIdentityDocuments(country: string): Promise<{ data: AcceptedIdentityDocument[] }> {
    return this.client.get<{ data: AcceptedIdentityDocument[] }>(
      `/api/v2/customers/individual/countries/${encodeURIComponent(country)}/identity_documents`,
    );
  }
}
