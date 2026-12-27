import {
  AIRPORT_COORDINATES,
  IATA_AIRLINES,
  IATA_AIRPORTS,
  calculateGreatCircleDistanceKm,
  findAirportByCode,
  getCountryNameFromCode,
  type IataAirline,
} from './iataDirectory.ts';
import type { FlightResult, NearbyCountryFlightSuggestion } from './types.ts';

export type CarrierPriorityTier = 'home' | 'nearby' | 'global';

/**
 * All 27 European Union member state ISO-3166-1 alpha-2 codes.
 */
export const EU_27_CODES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR',
  'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
  'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
]);

/**
 * World region label map covering EU-27, Europe, North America, Latin America,
 * Middle East, Asia, Oceania, and Africa.
 */
export const WORLD_REGION_BY_COUNTRY: Record<string, string> = {
  // European Union (27)
  AT: 'European Union', BE: 'European Union', BG: 'European Union', HR: 'European Union',
  CY: 'European Union', CZ: 'European Union', DK: 'European Union', EE: 'European Union',
  FI: 'European Union', FR: 'European Union', DE: 'European Union', GR: 'European Union',
  HU: 'European Union', IE: 'European Union', IT: 'European Union', LV: 'European Union',
  LT: 'European Union', LU: 'European Union', MT: 'European Union', NL: 'European Union',
  PL: 'European Union', PT: 'European Union', RO: 'European Union', SK: 'European Union',
  SI: 'European Union', ES: 'European Union', SE: 'European Union',
  // Europe (Non-EU)
  GB: 'Europe', CH: 'Europe', NO: 'Europe', IS: 'Europe', TR: 'Europe',
  RS: 'Europe', AL: 'Europe', BA: 'Europe', ME: 'Europe', MK: 'Europe',
  MD: 'Europe', UA: 'Europe', GE: 'Europe', AM: 'Europe', AZ: 'Europe',
  BY: 'Europe', RU: 'Europe',
  // North America
  US: 'North America', CA: 'North America',
  // Latin America & Caribbean
  MX: 'Latin America', BR: 'Latin America', AR: 'Latin America', CL: 'Latin America',
  CO: 'Latin America', PE: 'Latin America', PA: 'Latin America', EC: 'Latin America',
  UY: 'Latin America', PY: 'Latin America', BO: 'Latin America', VE: 'Latin America',
  CR: 'Latin America', GT: 'Latin America', SV: 'Latin America', HN: 'Latin America',
  NI: 'Latin America', DO: 'Latin America', JM: 'Latin America', BS: 'Latin America',
  TT: 'Latin America', CU: 'Latin America', GP: 'Latin America', SX: 'Latin America',
  // Middle East
  AE: 'Middle East', QA: 'Middle East', SA: 'Middle East', OM: 'Middle East',
  BH: 'Middle East', KW: 'Middle East', JO: 'Middle East', LB: 'Middle East',
  IL: 'Middle East', IQ: 'Middle East', IR: 'Middle East', YE: 'Middle East',
  // Asia
  BD: 'Asia', IN: 'Asia', NP: 'Asia', LK: 'Asia', MV: 'Asia', PK: 'Asia', BT: 'Asia',
  TH: 'Asia', MY: 'Asia', SG: 'Asia', ID: 'Asia', VN: 'Asia', PH: 'Asia',
  KH: 'Asia', LA: 'Asia', MM: 'Asia', BN: 'Asia',
  CN: 'Asia', HK: 'Asia', MO: 'Asia', TW: 'Asia', JP: 'Asia', KR: 'Asia',
  KZ: 'Asia', UZ: 'Asia', MN: 'Asia', KG: 'Asia', TJ: 'Asia', AF: 'Asia',
  // Oceania
  AU: 'Oceania', NZ: 'Oceania', FJ: 'Oceania', PG: 'Oceania',
  // Africa
  EG: 'Africa', ZA: 'Africa', KE: 'Africa', ET: 'Africa', NG: 'Africa',
  GH: 'Africa', MA: 'Africa', DZ: 'Africa', TN: 'Africa', TZ: 'Africa',
  UG: 'Africa', RW: 'Africa', SN: 'Africa', CI: 'Africa', MU: 'Africa',
  NA: 'Africa', BW: 'Africa', ZW: 'Africa', AO: 'Africa', MZ: 'Africa',
  CM: 'Africa', GA: 'Africa', MG: 'Africa', MR: 'Africa', SC: 'Africa',
  SD: 'Africa', TG: 'Africa', ZM: 'Africa',
};

export function isEuMemberCountry(countryCode?: string | null): boolean {
  const cc = (countryCode || '').trim().toUpperCase();
  return Boolean(cc && EU_27_CODES.has(cc));
}

export function getCountryRegionLabel(countryCode?: string | null): string {
  const cc = (countryCode || '').trim().toUpperCase();
  if (!cc) return 'International';
  return WORLD_REGION_BY_COUNTRY[cc] || 'International';
}

/**
 * Geographic neighbor and close short-haul aviation corridor map (ISO-3166-1 alpha-2).
 * Complete coverage across EU-27, Europe, North & Latin America, Middle East, Asia, Oceania & Africa.
 */
export const COUNTRY_NEIGHBORS: Record<string, string[]> = {
  // === European Union (EU-27) ===
  DE: ['AT', 'CH', 'NL', 'BE', 'FR', 'DK', 'PL', 'CZ', 'LU', 'IT', 'GB', 'SE', 'NO', 'ES'],
  AT: ['DE', 'CH', 'CZ', 'HU', 'IT', 'SI', 'SK', 'PL', 'HR', 'RO', 'FR'],
  BE: ['NL', 'FR', 'DE', 'LU', 'GB', 'CH', 'ES', 'IT', 'PT', 'AT'],
  BG: ['RO', 'GR', 'TR', 'RS', 'HU', 'AT', 'DE', 'IT', 'PL'],
  CY: ['GR', 'TR', 'EG', 'LB', 'IL', 'JO', 'IT', 'AT', 'GB'],
  CZ: ['DE', 'AT', 'PL', 'SK', 'HU', 'CH', 'NL', 'FR', 'IT', 'GB'],
  DK: ['SE', 'NO', 'DE', 'NL', 'FI', 'GB', 'PL', 'IS', 'LV', 'EE', 'FR'],
  EE: ['FI', 'LV', 'LT', 'SE', 'DK', 'PL', 'DE', 'NO', 'GB'],
  FI: ['SE', 'NO', 'DK', 'EE', 'LV', 'PL', 'DE', 'NL', 'GB'],
  FR: ['BE', 'CH', 'DE', 'ES', 'IT', 'GB', 'NL', 'LU', 'PT', 'IE', 'AT', 'MA'],
  GR: ['IT', 'TR', 'BG', 'CY', 'AT', 'DE', 'RO', 'AL', 'MK', 'EG', 'FR'],
  HR: ['SI', 'AT', 'HU', 'IT', 'RS', 'BA', 'DE', 'CH', 'PL', 'GB'],
  HU: ['AT', 'SK', 'RO', 'HR', 'RS', 'CZ', 'PL', 'DE', 'IT', 'SI'],
  IE: ['GB', 'FR', 'NL', 'BE', 'ES', 'DE', 'PT', 'IT', 'DK', 'CH'],
  IT: ['CH', 'AT', 'FR', 'DE', 'ES', 'GR', 'HR', 'SI', 'HU', 'MT', 'RO', 'GB'],
  LT: ['LV', 'PL', 'EE', 'SE', 'DK', 'DE', 'FI', 'GB', 'AT'],
  LU: ['BE', 'FR', 'DE', 'NL', 'CH', 'GB', 'IT', 'ES', 'PT', 'AT'],
  LV: ['LT', 'EE', 'SE', 'FI', 'DK', 'PL', 'DE', 'NO', 'GB', 'NL'],
  MT: ['IT', 'GR', 'TN', 'CY', 'DE', 'FR', 'GB', 'ES', 'AT', 'TR'],
  NL: ['BE', 'DE', 'GB', 'FR', 'DK', 'LU', 'NO', 'SE', 'CH', 'ES', 'IT'],
  PL: ['DE', 'CZ', 'SK', 'AT', 'LT', 'DK', 'SE', 'HU', 'UA', 'NL', 'GB'],
  PT: ['ES', 'FR', 'GB', 'DE', 'CH', 'NL', 'BE', 'MA', 'IT', 'IE'],
  RO: ['BG', 'HU', 'RS', 'MD', 'GR', 'AT', 'DE', 'TR', 'IT', 'PL'],
  SE: ['NO', 'DK', 'FI', 'DE', 'PL', 'EE', 'LV', 'GB', 'NL', 'CH'],
  SI: ['AT', 'IT', 'HR', 'HU', 'DE', 'CH', 'RS', 'CZ', 'PL', 'FR'],
  SK: ['AT', 'CZ', 'PL', 'HU', 'DE', 'IT', 'HR', 'GB', 'NL', 'RO'],
  ES: ['PT', 'FR', 'IT', 'MA', 'GB', 'DE', 'CH', 'BE', 'NL', 'IE'],

  // === Europe (Non-EU) ===
  GB: ['IE', 'FR', 'NL', 'BE', 'DE', 'ES', 'PT', 'DK', 'NO', 'CH', 'IT', 'SE'],
  CH: ['DE', 'AT', 'FR', 'IT', 'NL', 'BE', 'ES', 'GB', 'PT', 'PL'],
  NO: ['SE', 'DK', 'FI', 'GB', 'DE', 'NL', 'IS', 'PL', 'ES'],
  IS: ['GB', 'DK', 'NO', 'SE', 'DE', 'NL', 'FR', 'IE', 'CA', 'US'],
  TR: ['GR', 'BG', 'GE', 'AZ', 'CY', 'DE', 'AT', 'RO', 'EG', 'AE', 'SA'],
  RS: ['HR', 'HU', 'RO', 'BG', 'BA', 'ME', 'MK', 'AT', 'DE', 'IT', 'TR'],
  AL: ['GR', 'IT', 'ME', 'MK', 'RS', 'AT', 'DE', 'TR', 'CH', 'GB'],
  BA: ['HR', 'RS', 'ME', 'AT', 'DE', 'IT', 'SI', 'CH', 'TR'],
  ME: ['HR', 'RS', 'AL', 'BA', 'IT', 'AT', 'DE', 'TR', 'CH'],
  MK: ['GR', 'BG', 'RS', 'AL', 'AT', 'DE', 'IT', 'CH', 'TR'],
  MD: ['RO', 'UA', 'BG', 'PL', 'AT', 'DE', 'IT', 'TR', 'GR'],
  UA: ['PL', 'RO', 'HU', 'SK', 'MD', 'DE', 'AT', 'TR', 'LT', 'CZ'],
  GE: ['TR', 'AZ', 'AM', 'GR', 'AT', 'DE', 'PL', 'AE', 'QA'],
  AM: ['GE', 'TR', 'GR', 'CY', 'AT', 'DE', 'FR', 'AE', 'QA'],
  AZ: ['GE', 'TR', 'KZ', 'UZ', 'AT', 'DE', 'AE', 'QA', 'GB'],

  // === North America ===
  US: ['CA', 'MX', 'BS', 'JM', 'DO', 'PA', 'CO', 'GB', 'FR', 'DE', 'JP'],
  CA: ['US', 'MX', 'GB', 'FR', 'IS', 'DE', 'NL', 'JM', 'DO', 'PA'],

  // === Latin America & Caribbean ===
  MX: ['US', 'CA', 'GT', 'PA', 'CO', 'CU', 'CR', 'SV', 'HN', 'ES', 'BR'],
  BR: ['AR', 'UY', 'CL', 'PY', 'BO', 'PE', 'CO', 'PA', 'PT', 'ES', 'US'],
  AR: ['CL', 'UY', 'BR', 'PY', 'BO', 'PE', 'CO', 'PA', 'ES', 'US'],
  CL: ['AR', 'PE', 'BO', 'BR', 'UY', 'CO', 'PA', 'EC', 'US', 'ES'],
  CO: ['PA', 'EC', 'PE', 'VE', 'BR', 'MX', 'CR', 'DO', 'US', 'ES'],
  PE: ['CL', 'EC', 'CO', 'BO', 'BR', 'AR', 'PA', 'MX', 'US', 'ES'],
  PA: ['CO', 'CR', 'US', 'MX', 'EC', 'PE', 'DO', 'GT', 'BR', 'CL'],
  EC: ['CO', 'PE', 'PA', 'BR', 'CL', 'MX', 'US', 'AR', 'ES'],
  UY: ['AR', 'BR', 'CL', 'PY', 'PE', 'CO', 'PA', 'ES', 'US'],
  PY: ['AR', 'BR', 'UY', 'BO', 'CL', 'PE', 'PA', 'CO', 'ES'],
  BO: ['PE', 'CL', 'AR', 'BR', 'PY', 'CO', 'PA', 'EC', 'US'],
  CR: ['PA', 'NI', 'GT', 'SV', 'HN', 'CO', 'MX', 'US', 'DO'],
  GT: ['MX', 'SV', 'HN', 'CR', 'PA', 'CO', 'US', 'DO', 'NI'],
  SV: ['GT', 'HN', 'NI', 'CR', 'PA', 'MX', 'CO', 'US', 'DO'],
  HN: ['GT', 'SV', 'NI', 'CR', 'PA', 'MX', 'CO', 'US', 'JM'],
  NI: ['CR', 'HN', 'SV', 'GT', 'PA', 'MX', 'CO', 'US'],
  DO: ['US', 'JM', 'PA', 'CO', 'MX', 'CA', 'BS', 'TT', 'ES'],
  JM: ['US', 'CA', 'BS', 'DO', 'TT', 'PA', 'CO', 'MX', 'GB'],
  BS: ['US', 'CA', 'JM', 'DO', 'TT', 'MX', 'PA', 'GB'],
  TT: ['JM', 'DO', 'PA', 'CO', 'US', 'CA', 'BS', 'GB', 'NL'],
  CU: ['MX', 'PA', 'CO', 'DO', 'JM', 'CA', 'ES', 'FR', 'US'],

  // === Middle East ===
  AE: ['OM', 'QA', 'BH', 'SA', 'KW', 'JO', 'EG', 'IN', 'PK', 'TR', 'LB'],
  QA: ['BH', 'AE', 'SA', 'OM', 'KW', 'JO', 'EG', 'IN', 'PK', 'TR', 'LB'],
  SA: ['BH', 'AE', 'QA', 'KW', 'OM', 'JO', 'EG', 'TR', 'PK', 'IN', 'LB'],
  OM: ['AE', 'SA', 'QA', 'BH', 'KW', 'IN', 'PK', 'EG', 'JO', 'TR'],
  BH: ['SA', 'QA', 'AE', 'KW', 'OM', 'JO', 'EG', 'IN', 'TR', 'LB'],
  KW: ['SA', 'BH', 'QA', 'AE', 'OM', 'JO', 'EG', 'TR', 'IN', 'LB'],
  JO: ['EG', 'SA', 'AE', 'QA', 'LB', 'IQ', 'TR', 'CY', 'KW'],
  LB: ['JO', 'CY', 'EG', 'AE', 'QA', 'SA', 'KW', 'TR', 'FR', 'GR'],
  IL: ['CY', 'GR', 'TR', 'EG', 'JO', 'AE', 'IT', 'DE', 'FR', 'US'],
  IQ: ['JO', 'KW', 'SA', 'AE', 'QA', 'TR', 'EG', 'LB', 'BH'],

  // === South Asia ===
  BD: ['IN', 'NP', 'BT', 'LK', 'MM', 'TH', 'MY', 'SG', 'MV', 'AE', 'PK'],
  IN: ['BD', 'NP', 'LK', 'BT', 'MV', 'AE', 'OM', 'TH', 'MY', 'SG', 'QA', 'PK'],
  NP: ['IN', 'BD', 'BT', 'TH', 'MY', 'CN', 'QA', 'AE', 'SG'],
  LK: ['IN', 'MV', 'BD', 'SG', 'MY', 'TH', 'AE', 'QA', 'OM'],
  MV: ['LK', 'IN', 'BD', 'SG', 'MY', 'AE', 'QA', 'TH', 'GB'],
  PK: ['AE', 'OM', 'QA', 'SA', 'IN', 'BH', 'KW', 'CN', 'TR', 'MY'],
  BT: ['IN', 'BD', 'NP', 'TH', 'SG', 'MY'],

  // === East, Southeast & Central Asia ===
  TH: ['MY', 'SG', 'VN', 'KH', 'LA', 'MM', 'ID', 'HK', 'BD', 'IN', 'CN'],
  MY: ['SG', 'TH', 'ID', 'BN', 'VN', 'PH', 'KH', 'IN', 'HK', 'AU'],
  SG: ['MY', 'ID', 'TH', 'VN', 'PH', 'KH', 'BN', 'HK', 'IN', 'AU', 'JP'],
  ID: ['SG', 'MY', 'TH', 'PH', 'AU', 'VN', 'HK', 'BN', 'JP'],
  VN: ['TH', 'KH', 'LA', 'SG', 'MY', 'HK', 'CN', 'TW', 'KR', 'JP'],
  PH: ['HK', 'TW', 'SG', 'MY', 'TH', 'VN', 'JP', 'KR', 'ID', 'AU'],
  KH: ['TH', 'VN', 'LA', 'SG', 'MY', 'CN', 'HK', 'KR'],
  LA: ['TH', 'VN', 'KH', 'CN', 'SG', 'MY', 'KR'],
  MM: ['TH', 'BD', 'IN', 'SG', 'MY', 'CN', 'VN'],
  BN: ['MY', 'SG', 'ID', 'PH', 'TH', 'HK', 'VN', 'AU'],
  CN: ['HK', 'MO', 'TW', 'KR', 'JP', 'VN', 'TH', 'SG', 'MY', 'KZ', 'MN'],
  HK: ['MO', 'CN', 'TW', 'PH', 'VN', 'TH', 'SG', 'JP', 'KR', 'MY'],
  MO: ['HK', 'CN', 'TW', 'PH', 'TH', 'SG', 'MY', 'VN', 'JP', 'KR'],
  TW: ['HK', 'JP', 'KR', 'PH', 'VN', 'TH', 'SG', 'MY', 'MO'],
  JP: ['KR', 'TW', 'HK', 'CN', 'PH', 'VN', 'TH', 'SG', 'MY', 'AU'],
  KR: ['JP', 'CN', 'TW', 'HK', 'VN', 'TH', 'PH', 'SG', 'MY', 'MN'],
  KZ: ['UZ', 'CN', 'AZ', 'GE', 'TR', 'AE', 'KR', 'DE', 'IN'],
  UZ: ['KZ', 'AZ', 'GE', 'TR', 'AE', 'CN', 'KR', 'IN', 'DE'],
  MN: ['CN', 'KR', 'JP', 'KZ', 'HK', 'TH', 'TR', 'DE'],

  // === Oceania ===
  AU: ['NZ', 'SG', 'ID', 'MY', 'PG', 'FJ', 'TH', 'PH', 'JP', 'HK'],
  NZ: ['AU', 'FJ', 'SG', 'PG', 'JP', 'HK', 'US', 'MY'],
  FJ: ['AU', 'NZ', 'PG', 'SG', 'HK', 'JP', 'US'],
  PG: ['AU', 'NZ', 'FJ', 'SG', 'PH', 'ID', 'HK', 'JP'],

  // === Africa ===
  EG: ['SA', 'JO', 'AE', 'QA', 'TR', 'GR', 'CY', 'TN', 'MA', 'ET', 'KE'],
  ZA: ['NA', 'BW', 'ZW', 'MZ', 'KE', 'ET', 'MU', 'AO', 'AE', 'GB'],
  KE: ['TZ', 'UG', 'ET', 'RW', 'EG', 'ZA', 'MU', 'AE', 'QA', 'GB'],
  ET: ['KE', 'TZ', 'UG', 'RW', 'EG', 'SA', 'AE', 'ZA', 'GH', 'NG'],
  NG: ['GH', 'CM', 'SN', 'CI', 'ZA', 'ET', 'MA', 'EG', 'GB', 'FR'],
  GH: ['NG', 'SN', 'CI', 'CM', 'MA', 'ET', 'ZA', 'GB', 'NL'],
  MA: ['ES', 'PT', 'FR', 'DZ', 'TN', 'SN', 'EG', 'GB', 'DE'],
  DZ: ['TN', 'MA', 'FR', 'ES', 'IT', 'DE', 'TR', 'EG', 'QA'],
  TN: ['DZ', 'MA', 'IT', 'FR', 'DE', 'TR', 'EG', 'MT', 'AE'],
  TZ: ['KE', 'UG', 'RW', 'ET', 'ZA', 'MZ', 'AE', 'QA', 'OM'],
  UG: ['KE', 'TZ', 'RW', 'ET', 'EG', 'ZA', 'AE', 'QA', 'TR'],
  RW: ['KE', 'TZ', 'UG', 'ET', 'ZA', 'NG', 'GH', 'QA', 'TR', 'BE'],
  SN: ['MA', 'CI', 'GH', 'NG', 'FR', 'ES', 'PT', 'BE', 'ET'],
  CI: ['GH', 'SN', 'NG', 'CM', 'MA', 'FR', 'BE', 'ET', 'KE'],
  MU: ['ZA', 'KE', 'MG', 'SC', 'AE', 'FR', 'GB', 'IN', 'SG'],
  NA: ['ZA', 'BW', 'AO', 'ZW', 'ZM', 'ET', 'DE', 'GB'],
  BW: ['ZA', 'NA', 'ZW', 'ZM', 'MZ', 'ET', 'KE', 'QA'],
  ZW: ['ZA', 'BW', 'ZM', 'MZ', 'NA', 'KE', 'ET', 'AE'],
  AO: ['NA', 'ZA', 'CM', 'NG', 'ET', 'PT', 'FR', 'AE'],
  MZ: ['ZA', 'TZ', 'ZW', 'BW', 'MU', 'ET', 'KE', 'PT', 'QA'],
  CM: ['NG', 'CI', 'GH', 'GA', 'ET', 'KE', 'FR', 'BE', 'TR'],
};

const CARGO_OR_NON_PAX_REGEX = /\b(cargo|freight|freighter|postal|air post|fedex|ups|dhl|atlas air|abx|polar air|kalitta|challenge air|silk way west|global crossing|hahnair|aerologic|cargolux|martinair|nippon cargo|aero logic|air bridges)\b/i;

const EXCLUDED_AIRLINE_CODES = new Set(['ZZ', 'QY', '5Y', 'FX', '5X', 'CV', '7L', 'GB', 'KZ', 'K4', 'PO', 'MP', 'D0', 'C8', 'M4', '3V', '5O']);

/**
 * Curated country flagship & primary regional passenger airlines covering ALL EU-27,
 * Europe, North & Latin America, Middle East, Asia, Oceania & Africa.
 */
const FLAGSHIP_AIRLINES_BY_COUNTRY: Record<string, string[]> = {
  // European Union (27)
  AT: ['OS', 'FR', 'W6', 'EW'],
  BE: ['SN', 'FR', 'TB', 'W6'],
  BG: ['FB', 'FR', 'W6'],
  CY: ['CY', 'W6', 'A3', 'U2'],
  CZ: ['QS', 'FR', 'W6', 'OK'],
  DE: ['LH', 'EW', 'DE', '4Y', 'CL', 'VL', 'X3', 'ZQ', 'FR'],
  DK: ['SK', 'DY', 'FR', 'W6'],
  EE: ['BT', 'AY', 'SK', 'LO', 'FR', 'W6'],
  ES: ['IB', 'UX', 'VY', 'YW', 'FR', 'V7', 'U2'],
  FI: ['AY', 'SK', 'DY', 'FR'],
  FR: ['AF', 'TO', 'SS', 'BF', 'U2', 'FR', 'V7'],
  GR: ['A3', 'GQ', 'OA', 'FR', 'U2'],
  HR: ['OU', 'FR', 'W6'],
  HU: ['W6', 'FR', 'LO'],
  IE: ['EI', 'FR'],
  IT: ['AZ', 'EN', 'NO', 'FR', 'U2', 'W6', 'VY'],
  LT: ['BT', 'FR', 'W6', 'LO'],
  LU: ['LG', 'FR', 'LH', 'KL'],
  LV: ['BT', 'FR', 'W6', 'AY'],
  MT: ['KM', 'FR', 'W6', 'AZ'],
  NL: ['KL', 'HV', 'U2', 'FR'],
  PL: ['LO', 'FR', 'W6'],
  PT: ['TP', 'S4', 'FR', 'U2'],
  RO: ['RO', 'W6', 'FR', 'H4'],
  SE: ['SK', 'DY', 'FR', 'AY'],
  SI: ['OU', 'LH', 'OS', 'JU', 'FR', 'LO'],
  SK: ['QS', 'FR', 'W6', 'OS', 'LO'],

  // Europe (Non-EU)
  GB: ['BA', 'VS', 'U2', 'LS', 'LM', 'FR'],
  CH: ['LX', 'WK', 'U2', 'LH'],
  NO: ['SK', 'DY', 'WF', 'FR'],
  IS: ['FI', 'SK', 'DY', 'U2'],
  TR: ['TK', 'PC', 'XQ', 'VF'],
  RS: ['JU', 'W6', 'OS', 'LH'],
  AL: ['ZB', 'W6', 'FR', 'A3'],
  BA: ['OU', 'JU', 'OS', 'W6'],
  ME: ['JU', 'W6', 'OS', 'A3'],
  MK: ['W6', 'OS', 'OU', 'TK'],
  MD: ['RO', 'W6', 'TK', 'OS'],
  UA: ['PS', 'LO', 'FR', 'W6'],
  GE: ['A9', 'TK', 'W6', 'LH'],
  AM: ['6A', 'W6', 'A3', 'OS'],
  AZ: ['J2', 'TK', 'FZ', 'QR'],

  // North America
  US: ['AA', 'DL', 'UA', 'WN', 'B6', 'AS', 'NK', 'F9'],
  CA: ['AC', 'WS', 'PD', 'TS'],

  // Latin America & Caribbean
  MX: ['AM', 'Y4', 'VB'],
  BR: ['G3', 'AD', 'LA'],
  AR: ['AR', 'LA', 'H2'],
  CL: ['LA', 'H2', 'AR'],
  CO: ['AV', 'P5', 'CM', 'LA'],
  PE: ['JZ', 'LP', 'LA', 'AV'],
  PA: ['CM', 'AV', 'AM'],
  EC: ['AV', 'CM', 'LA'],
  UY: ['AR', 'LA', 'G3', 'CM'],
  PY: ['PZ', 'ZP', 'AR', 'CM'],
  BO: ['OB', 'LA', 'AV', 'CM'],
  CR: ['CM', 'AV', 'AM'],
  GT: ['5U', 'AV', 'CM', 'AM'],
  SV: ['AV', 'CM', 'AM'],
  HN: ['AV', 'CM', 'NK'],
  NI: ['AV', 'CM', 'AM'],
  DO: ['DM', 'CM', 'AA', 'B6'],
  JM: ['BW', 'B6', 'AA'],
  BS: ['UP', 'AA', 'B6'],
  TT: ['BW', 'CM', 'AA'],
  CU: ['CU', 'CM', 'AM'],

  // Middle East
  AE: ['EK', 'EY', 'FZ', 'G9', '3L'],
  QA: ['QR'],
  SA: ['SV', 'XY', 'F3'],
  OM: ['WY', 'OV'],
  BH: ['GF'],
  KW: ['KU', 'J9'],
  JO: ['RJ'],
  LB: ['ME', 'RJ', 'TK'],
  IL: ['LY', 'IZ', '6H'],
  IQ: ['IA', 'RJ', 'FZ', 'TK'],

  // South Asia
  BD: ['BG', 'BS', '2A', 'VQ'],
  IN: ['AI', '6E', 'UK', 'SG', 'QP', 'IX'],
  PK: ['PK', 'PA', 'ER'],
  LK: ['UL'],
  NP: ['RA', 'U4', 'YT'],
  MV: ['Q2', 'UL', '6E'],
  BT: ['KB', 'B3'],

  // East, Southeast & Central Asia
  TH: ['TG', 'PG', 'DD', 'FD'],
  MY: ['MH', 'AK', 'OD', 'D7'],
  SG: ['SQ', 'TR', '3K'],
  ID: ['GA', 'JT', 'QG'],
  VN: ['VN', 'VJ', 'QH'],
  PH: ['PR', '5J', 'Z2'],
  KH: ['K6', 'TG', 'VN'],
  LA: ['QV', 'TG', 'VN'],
  MM: ['8M', 'TG', 'SQ'],
  BN: ['BI', 'MH', 'SQ'],
  CN: ['CA', 'MU', 'CZ', 'HU', 'MF', '3U'],
  HK: ['CX', 'UO', 'HX'],
  MO: ['NX', 'CX', 'CZ'],
  TW: ['CI', 'BR', 'JX'],
  JP: ['NH', 'JL', 'MM'],
  KR: ['KE', 'OZ', '7C', 'LJ'],
  KZ: ['KC', 'HY', 'TK'],
  UZ: ['HY', 'KC', 'TK'],
  MN: ['OM', 'KE', 'CA'],

  // Oceania
  AU: ['QF', 'VA', 'JQ'],
  NZ: ['NZ', 'QF', 'JQ'],
  FJ: ['FJ', 'NZ', 'QF'],
  PG: ['PX', 'QF', 'FJ'],

  // Africa
  EG: ['MS', 'SM', 'NE'],
  ZA: ['SA', 'FA', '4Z'],
  KE: ['KQ', 'ET'],
  ET: ['ET', 'KQ'],
  NG: ['P4', 'QI', 'ET'],
  GH: ['AW', 'P4', 'ET'],
  MA: ['AT', 'AF', 'IB'],
  DZ: ['AH', 'SF', 'AF'],
  TN: ['TU', 'BJ', 'AF'],
  TZ: ['TC', 'PW', 'KQ'],
  UG: ['UR', 'KQ', 'ET'],
  RW: ['WB', 'KQ', 'ET'],
  SN: ['HC', 'AT', 'AF'],
  CI: ['HF', 'HC', 'AT'],
  MU: ['MK', 'SA', 'EK'],
  NA: ['WV', 'SA', '4Z'],
  BW: ['BP', 'SA', '4Z'],
  ZW: ['FN', 'SA', 'KQ'],
  AO: ['DT', 'TP', 'ET'],
  MZ: ['TM', 'SA', 'ET'],
  CM: ['QC', 'HF', 'ET'],
};

const KNOWN_HUBS_BY_COUNTRY: Record<string, string[]> = {
  // EU-27
  DE: ['FRA', 'MUC', 'BER', 'DUS', 'HAM'],
  AT: ['VIE'],
  BE: ['BRU'],
  BG: ['SOF', 'VAR'],
  CY: ['LCA'],
  CZ: ['PRG'],
  DK: ['CPH'],
  EE: ['TLL'],
  ES: ['MAD', 'BCN', 'PMI', 'AGP'],
  FI: ['HEL'],
  FR: ['CDG', 'ORY', 'LYS', 'NCE', 'MRS', 'TLS'],
  GR: ['ATH', 'SKG', 'HER'],
  HR: ['ZAG', 'SPU'],
  HU: ['BUD'],
  IE: ['DUB'],
  IT: ['FCO', 'MXP', 'LIN', 'VCE', 'NAP'],
  LT: ['VNO'],
  LU: ['LUX'],
  LV: ['RIX'],
  MT: ['MLA'],
  NL: ['AMS'],
  PL: ['WAW', 'KRK', 'GDN'],
  PT: ['LIS', 'OPO'],
  RO: ['OTP', 'CLJ'],
  SE: ['ARN', 'GOT'],
  SI: ['LJU'],
  SK: ['BTS'],
  // Europe (Non-EU)
  GB: ['LHR', 'LGW', 'MAN', 'EDI', 'BHX'],
  CH: ['ZRH', 'GVA'],
  NO: ['OSL', 'BGO'],
  IS: ['KEF'],
  TR: ['IST', 'SAW', 'AYT'],
  RS: ['BEG'],
  AL: ['TIA'],
  BA: ['SJJ'],
  ME: ['TGD'],
  MK: ['SKP'],
  MD: ['RMO'],
  UA: ['KBP'],
  GE: ['TBS'],
  AM: ['EVN'],
  AZ: ['GYD'],
  // South Asia
  BD: ['DAC', 'CGP'],
  IN: ['DEL', 'BOM', 'CCU', 'BLR'],
  NP: ['KTM'],
  LK: ['CMB'],
  MV: ['MLE'],
  PK: ['KHI', 'LHE', 'ISB'],
  BT: ['PBH'],
  // Middle East
  AE: ['DXB', 'AUH'],
  QA: ['DOH'],
  SA: ['RUH', 'JED', 'DMM'],
  OM: ['MCT'],
  BH: ['BAH'],
  KW: ['KWI'],
  JO: ['AMM'],
  LB: ['BEY'],
  IL: ['TLV'],
  IQ: ['BGW'],
  // East, SE & Central Asia
  TH: ['BKK', 'DMK', 'HKT'],
  MY: ['KUL', 'PEN'],
  SG: ['SIN'],
  ID: ['CGK', 'DPS'],
  VN: ['SGN', 'HAN'],
  PH: ['MNL', 'CEB'],
  KH: ['PNH'],
  LA: ['VTE'],
  MM: ['RGN'],
  BN: ['BWN'],
  CN: ['PEK', 'PVG', 'CAN'],
  HK: ['HKG'],
  MO: ['MFM'],
  TW: ['TPE'],
  JP: ['HND', 'NRT', 'KIX'],
  KR: ['ICN'],
  KZ: ['ALA', 'NQZ'],
  UZ: ['TAS'],
  MN: ['UBN'],
  // Oceania
  AU: ['SYD', 'MEL', 'BNE'],
  NZ: ['AKL'],
  FJ: ['NAN'],
  PG: ['POM'],
  // North & Latin America
  US: ['JFK', 'LAX', 'ORD', 'MIA', 'SFO'],
  CA: ['YYZ', 'YVR', 'YUL'],
  MX: ['MEX'],
  BR: ['GRU'],
  AR: ['EZE'],
  CL: ['SCL'],
  CO: ['BOG'],
  PE: ['LIM'],
  PA: ['PTY'],
  EC: ['UIO'],
  UY: ['MVD'],
  PY: ['ASU'],
  BO: ['VVI'],
  CR: ['SJO'],
  GT: ['GUA'],
  SV: ['SAL'],
  HN: ['SAP'],
  NI: ['MGA'],
  DO: ['SDQ'],
  JM: ['KIN'],
  BS: ['NAS'],
  TT: ['POS'],
  CU: ['HAV'],
  // Africa
  EG: ['CAI'],
  ZA: ['JNB'],
  KE: ['NBO'],
  ET: ['ADD'],
  MA: ['CMN'],
  DZ: ['ALG'],
  TN: ['TUN'],
  NG: ['LOS'],
  GH: ['ACC'],
  TZ: ['DAR'],
  UG: ['EBB'],
  RW: ['KGL'],
  SN: ['DSS'],
  CI: ['ABJ'],
  MU: ['MRU'],
  NA: ['WDH'],
  BW: ['GBE'],
  MZ: ['MPM'],
  AO: ['LAD'],
  CM: ['DLA'],
};

const GLOBAL_NETWORK_POOLS: Record<string, string[]> = {
  'European Union': ['LH', 'AF', 'KL', 'IB', 'AZ', 'LX', 'OS', 'SK', 'AY', 'LO', 'SN', 'TP', 'BA', 'TK', 'EK', 'QR', 'SQ', 'DL', 'UA', 'AA', 'EW', 'VY', 'A3', 'EI', 'FR', 'U2', 'W6', 'BT', 'RO', 'OU'],
  Europe: ['BA', 'LH', 'AF', 'KL', 'LX', 'OS', 'TK', 'IB', 'AZ', 'SK', 'AY', 'LO', 'EK', 'QR', 'SQ', 'DL', 'UA', 'AA', 'EW', 'U2', 'FR', 'W6', 'A3', 'EI', 'TP'],
  'North America': ['AA', 'DL', 'UA', 'AC', 'WN', 'B6', 'AS', 'BA', 'LH', 'AF', 'KL', 'EK', 'QR', 'TK', 'NH', 'SQ', 'CX', 'QF', 'AM', 'LA', 'AV', 'CM', 'IB'],
  'Latin America': ['LA', 'AV', 'CM', 'AM', 'G3', 'AD', 'AR', 'AA', 'DL', 'UA', 'IB', 'AF', 'KL', 'LH', 'TP', 'EK', 'QR', 'TK', 'AC', 'UX', 'H2'],
  'Middle East': ['EK', 'QR', 'EY', 'SV', 'WY', 'GF', 'KU', 'RJ', 'FZ', 'G9', 'TK', 'LH', 'BA', 'AF', 'KL', 'SQ', 'AI', 'MS', 'ET', 'PK', 'UL'],
  Asia: ['SQ', 'CX', 'NH', 'JL', 'KE', 'OZ', 'TG', 'MH', 'BR', 'CI', 'VN', 'GA', 'PR', 'AI', '6E', 'EK', 'QR', 'EY', 'TK', 'LH', 'AF', 'KL', 'BA', 'QF', 'UA', 'CZ', 'MU', 'CA'],
  Oceania: ['QF', 'NZ', 'VA', 'JQ', 'FJ', 'SQ', 'CX', 'MH', 'TG', 'GA', 'EK', 'QR', 'EY', 'NH', 'JL', 'KE', 'PR', 'UA', 'AA', 'BA', 'LH', 'PX'],
  Africa: ['ET', 'KQ', 'SA', 'MS', 'AT', 'TU', 'AH', 'P4', 'WB', 'UR', 'HF', 'MK', 'EK', 'QR', 'TK', 'AF', 'KL', 'LH', 'BA', 'IB', 'TP', 'SN', 'SV'],
  International: ['EK', 'QR', 'TK', 'LH', 'AF', 'KL', 'BA', 'SQ', 'EY', 'IB', 'LX', 'OS', 'AZ', 'SK', 'AY', 'DL', 'UA', 'AA', 'NH', 'CX', 'QF', 'ET', 'LA', 'CM', 'AV'],
};

const AIRLINE_BY_CODE = (() => {
  const map = new Map<string, IataAirline>();
  for (const al of IATA_AIRLINES) {
    const code = (al.code || '').trim().toUpperCase().replace(/\*$/, '');
    if (!code || code.length < 2) continue;
    if (!isPassengerCarrier(al)) continue;
    if (!map.has(code)) {
      map.set(code, al);
    }
  }
  return map;
})();

const COUNTRY_CODE_BY_AIRLINE = (() => {
  const map = new Map<string, string>();
  for (const [code, al] of AIRLINE_BY_CODE.entries()) {
    if (al.countryCode) {
      map.set(code, al.countryCode.toUpperCase());
    }
  }
  return map;
})();

export function isPassengerCarrier(airline: IataAirline): boolean {
  const rawCode = (airline.code || '').trim().toUpperCase();
  if (!rawCode || rawCode.includes('*') || rawCode === 'ZZ') return false;
  const code = rawCode.replace(/\*$/, '');
  if (EXCLUDED_AIRLINE_CODES.has(code)) return false;
  const name = (airline.name || '').trim();
  if (!name) return false;
  if (CARGO_OR_NON_PAX_REGEX.test(name)) return false;
  return true;
}

export function resolveCarrierCountryCode(airlineCode?: string | null): string {
  const code = (airlineCode || '').trim().toUpperCase().replace(/\*$/, '');
  if (!code) return '';
  return COUNTRY_CODE_BY_AIRLINE.get(code) || '';
}

export function resolveAirportCountryCode(
  iataCode?: string | null,
  explicitCountryCode?: string | null,
  runtimeCache?: Map<string, string>,
): string {
  const explicit = (explicitCountryCode || '').trim().toUpperCase();
  if (explicit && explicit.length === 2) return explicit;
  const code = (iataCode || '').trim().toUpperCase().slice(0, 3);
  if (!code) return '';
  const cached = runtimeCache?.get(code);
  if (cached && cached.length === 2) return cached.toUpperCase();
  const local = findAirportByCode(code);
  if (local?.countryCode) return local.countryCode.toUpperCase();
  return '';
}

export function resolveRouteScopeGlobal(
  origin?: string | null,
  destination?: string | null,
  originCountryCode?: string | null,
  destCountryCode?: string | null,
  runtimeCache?: Map<string, string>,
): 'domestic' | 'international' {
  const oCc = resolveAirportCountryCode(origin, originCountryCode, runtimeCache);
  const dCc = resolveAirportCountryCode(destination, destCountryCode, runtimeCache);
  if (oCc && dCc && oCc === dCc) return 'domestic';
  return 'international';
}

export function getNeighborCountryCodes(countryCode?: string | null): string[] {
  const cc = (countryCode || '').trim().toUpperCase();
  if (!cc) return [];
  return COUNTRY_NEIGHBORS[cc] ?? [];
}

export function getAirlinesForCountry(countryCode?: string | null, maxCount = 12): IataAirline[] {
  const cc = (countryCode || '').trim().toUpperCase();
  if (!cc) return [];
  const seen = new Set<string>();
  const out: IataAirline[] = [];

  const flagships = FLAGSHIP_AIRLINES_BY_COUNTRY[cc] ?? [];
  for (const fc of flagships) {
    const al = AIRLINE_BY_CODE.get(fc);
    if (al && !seen.has(fc)) {
      seen.add(fc);
      out.push(al);
      if (out.length >= maxCount) return out;
    }
  }

  for (const al of IATA_AIRLINES) {
    if (!isPassengerCarrier(al)) continue;
    if ((al.countryCode || '').toUpperCase() !== cc) continue;
    const code = al.code.toUpperCase().replace(/\*$/, '');
    if (seen.has(code)) continue;
    seen.add(code);
    out.push(al);
    if (out.length >= maxCount) return out;
  }

  // Fallback to real carriers operating at airports in this country so ZERO countries ever return empty
  if (out.length === 0) {
    for (const ap of IATA_AIRPORTS) {
      if ((ap.countryCode || '').toUpperCase() !== cc) continue;
      for (const ac of ap.airlines ?? []) {
        const code = ac.toUpperCase().replace(/\*$/, '');
        const al = AIRLINE_BY_CODE.get(code);
        if (al && !seen.has(code)) {
          seen.add(code);
          out.push(al);
          if (out.length >= maxCount) return out;
        }
      }
    }
  }

  return out;
}

export function getGlobalNetworkAirlines(
  regionLabel?: string | null,
  excludeCodes?: Set<string>,
  maxCount = 24,
): IataAirline[] {
  const pool =
    GLOBAL_NETWORK_POOLS[regionLabel || 'International'] ?? GLOBAL_NETWORK_POOLS.International;
  const fallbackPool = GLOBAL_NETWORK_POOLS.International;
  const seen = new Set<string>(excludeCodes ? Array.from(excludeCodes).map((c) => c.toUpperCase()) : []);
  const out: IataAirline[] = [];

  for (const code of [...pool, ...fallbackPool]) {
    const upper = code.toUpperCase();
    if (seen.has(upper)) continue;
    const al = AIRLINE_BY_CODE.get(upper);
    if (!al) continue;
    seen.add(upper);
    out.push(al);
    if (out.length >= maxCount) break;
  }

  return out;
}

export function getHomeAndNearbyAirlines(
  originCountryCode?: string | null,
  destCountryCode?: string | null,
): {
  homeAirlines: IataAirline[];
  nearbyAirlines: IataAirline[];
  homeCountryCodes: Set<string>;
  nearbyCountryCodes: Set<string>;
} {
  const oCc = (originCountryCode || '').trim().toUpperCase();
  const dCc = (destCountryCode || '').trim().toUpperCase();
  const homeCountryCodes = new Set<string>();
  if (oCc) homeCountryCodes.add(oCc);
  if (dCc) homeCountryCodes.add(dCc);

  const homeSeen = new Set<string>();
  const homeAirlines: IataAirline[] = [];
  for (const cc of homeCountryCodes) {
    for (const al of getAirlinesForCountry(cc, 10)) {
      const code = al.code.toUpperCase();
      if (!homeSeen.has(code)) {
        homeSeen.add(code);
        homeAirlines.push(al);
        if (homeAirlines.length >= 12) break;
      }
    }
    if (homeAirlines.length >= 12) break;
  }

  const nearbyCountryCodes = new Set<string>();
  for (const cc of homeCountryCodes) {
    for (const n of getNeighborCountryCodes(cc)) {
      if (!homeCountryCodes.has(n)) nearbyCountryCodes.add(n);
    }
  }

  const nearbySeen = new Set<string>();
  const nearbyAirlines: IataAirline[] = [];
  // Pick 1 flagship carrier per neighbor country first for rich cross-border variety
  for (const nCc of nearbyCountryCodes) {
    const candidates = getAirlinesForCountry(nCc, 3);
    for (const al of candidates) {
      const code = al.code.toUpperCase();
      if (!homeSeen.has(code) && !nearbySeen.has(code)) {
        nearbySeen.add(code);
        nearbyAirlines.push(al);
        break;
      }
    }
    if (nearbyAirlines.length >= 16) break;
  }

  // Second pass to top up regional carriers if neighbor set was small
  if (nearbyAirlines.length < 12) {
    for (const nCc of nearbyCountryCodes) {
      const candidates = getAirlinesForCountry(nCc, 4);
      for (const al of candidates) {
        const code = al.code.toUpperCase();
        if (!homeSeen.has(code) && !nearbySeen.has(code)) {
          nearbySeen.add(code);
          nearbyAirlines.push(al);
          if (nearbyAirlines.length >= 16) break;
        }
      }
      if (nearbyAirlines.length >= 16) break;
    }
  }

  return { homeAirlines, nearbyAirlines, homeCountryCodes, nearbyCountryCodes };
}

export function classifyFlightCarrierPriority(
  flight: Pick<FlightResult, 'airlineCode' | 'origin' | 'destination' | 'routeOriginCountryCode' | 'routeDestCountryCode'>,
  originCountryCode?: string | null,
  destCountryCode?: string | null,
  runtimeCache?: Map<string, string>,
): {
  carrierPriority: CarrierPriorityTier;
  carrierCountryCode: string;
  carrierCountry: string;
  carrierRegion: string;
  isEuCarrier: boolean;
  routeOriginCountryCode: string;
  routeDestCountryCode: string;
  routeRegionLabel: string;
  isNearbyCountryFlight: boolean;
  nearbyCountryLabel?: string;
} {
  const oCc = resolveAirportCountryCode(flight.origin, originCountryCode || flight.routeOriginCountryCode, runtimeCache);
  const dCc = resolveAirportCountryCode(flight.destination, destCountryCode || flight.routeDestCountryCode, runtimeCache);
  const carrierCc = resolveCarrierCountryCode(flight.airlineCode);
  const carrierCountry = getCountryNameFromCode(carrierCc);
  const carrierRegion = getCountryRegionLabel(carrierCc);
  const isEuCarrier = isEuMemberCountry(carrierCc);
  const routeRegionLabel = isEuMemberCountry(oCc) || isEuMemberCountry(dCc)
    ? 'European Union'
    : getCountryRegionLabel(oCc || dCc);

  const homeSet = new Set<string>();
  if (oCc) homeSet.add(oCc);
  if (dCc) homeSet.add(dCc);

  if (carrierCc && homeSet.has(carrierCc)) {
    return {
      carrierPriority: 'home',
      carrierCountryCode: carrierCc,
      carrierCountry,
      carrierRegion,
      isEuCarrier,
      routeOriginCountryCode: oCc,
      routeDestCountryCode: dCc,
      routeRegionLabel,
      isNearbyCountryFlight: false,
    };
  }

  const neighborSet = new Set<string>();
  for (const cc of homeSet) {
    for (const n of getNeighborCountryCodes(cc)) {
      if (!homeSet.has(n)) neighborSet.add(n);
    }
  }

  if (carrierCc && neighborSet.has(carrierCc)) {
    return {
      carrierPriority: 'nearby',
      carrierCountryCode: carrierCc,
      carrierCountry,
      carrierRegion,
      isEuCarrier,
      routeOriginCountryCode: oCc,
      routeDestCountryCode: dCc,
      routeRegionLabel,
      isNearbyCountryFlight: true,
      nearbyCountryLabel: carrierCountry || carrierCc,
    };
  }

  // Any EU-27 carrier flying an intra-EU corridor is also treated as nearby/EU regional
  if (isEuCarrier && isEuMemberCountry(oCc) && isEuMemberCountry(dCc)) {
    return {
      carrierPriority: 'nearby',
      carrierCountryCode: carrierCc,
      carrierCountry,
      carrierRegion,
      isEuCarrier: true,
      routeOriginCountryCode: oCc,
      routeDestCountryCode: dCc,
      routeRegionLabel,
      isNearbyCountryFlight: true,
      nearbyCountryLabel: `${carrierCountry || carrierCc} (EU)`,
    };
  }

  return {
    carrierPriority: 'global',
    carrierCountryCode: carrierCc,
    carrierCountry,
    carrierRegion,
    isEuCarrier,
    routeOriginCountryCode: oCc,
    routeDestCountryCode: dCc,
    routeRegionLabel,
    isNearbyCountryFlight: false,
  };
}

export function getCarrierPriorityRank(priority?: CarrierPriorityTier): number {
  if (priority === 'home') return 0;
  if (priority === 'nearby') return 1;
  return 2;
}

/**
 * Normalizes flightScope globally (any country's domestic route = 'domestic'),
 * attaches carrierPriority tags ('home' -> 'nearby' -> 'global') plus region metadata,
 * and sorts each tier by cheapest price first, then shortest duration.
 */
export function annotateAndRankFlights(
  flights: FlightResult[],
  origin: string,
  destination: string,
  originCountryCode?: string | null,
  destCountryCode?: string | null,
  runtimeCache?: Map<string, string>,
): FlightResult[] {
  const oCc = resolveAirportCountryCode(origin, originCountryCode, runtimeCache);
  const dCc = resolveAirportCountryCode(destination, destCountryCode, runtimeCache);
  const isRouteDomestic = Boolean(oCc && dCc && oCc === dCc);

  const annotated = flights.map((flight) => {
    const info = classifyFlightCarrierPriority(flight, oCc, dCc, runtimeCache);
    const legDomestic = resolveRouteScopeGlobal(flight.origin, flight.destination, info.routeOriginCountryCode, info.routeDestCountryCode, runtimeCache) === 'domestic';
    return {
      ...flight,
      flightScope: (isRouteDomestic || legDomestic ? 'domestic' : 'international') as 'domestic' | 'international',
      carrierPriority: info.carrierPriority,
      carrierCountryCode: info.carrierCountryCode || flight.carrierCountryCode,
      carrierCountry: info.carrierCountry || flight.carrierCountry,
      carrierRegion: info.carrierRegion || flight.carrierRegion,
      isEuCarrier: info.isEuCarrier,
      routeRegionLabel: info.routeRegionLabel,
      routeOriginCountryCode: info.routeOriginCountryCode || flight.routeOriginCountryCode,
      routeDestCountryCode: info.routeDestCountryCode || flight.routeDestCountryCode,
      isNearbyCountryFlight: info.isNearbyCountryFlight,
      nearbyCountryLabel: info.nearbyCountryLabel,
    };
  });

  return annotated.sort((a, b) => {
    const rankA = getCarrierPriorityRank(a.carrierPriority);
    const rankB = getCarrierPriorityRank(b.carrierPriority);
    if (rankA !== rankB) return rankA - rankB;
    const directA = (a.stops ?? 0) === 0 ? 0 : 1;
    const directB = (b.stops ?? 0) === 0 ? 0 : 1;
    if (directA !== directB) return directA - directB;
    const priceA = Number.isFinite(a.basePrice) ? a.basePrice : 999999;
    const priceB = Number.isFinite(b.basePrice) ? b.basePrice : 999999;
    if (priceA !== priceB) return priceA - priceB;
    const durA = Number.isFinite(a.durationMinutes) && a.durationMinutes > 0 ? a.durationMinutes : 99999;
    const durB = Number.isFinite(b.durationMinutes) && b.durationMinutes > 0 ? b.durationMinutes : 99999;
    return durA - durB;
  });
}

export function estimateShortHaulBaseFare(distanceKm: number, isDomestic: boolean): number {
  const safeKm = Math.max(120, Math.min(18000, distanceKm || 500));
  if (isDomestic) {
    return Math.round(Math.max(36, Math.min(260, 28 + safeKm * 0.082)));
  }
  if (safeKm < 900) return Math.round(Math.max(48, 34 + safeKm * 0.085));
  if (safeKm < 2500) return Math.round(Math.max(92, 55 + safeKm * 0.072));
  if (safeKm < 6000) return Math.round(Math.max(210, 120 + safeKm * 0.062));
  return Math.round(Math.max(390, 180 + safeKm * 0.056));
}

function getAirportDistanceSafe(orig: string, dest: string): number {
  const a = AIRPORT_COORDINATES[orig.toUpperCase()];
  const b = AIRPORT_COORDINATES[dest.toUpperCase()];
  if (a && b) return calculateGreatCircleDistanceKm(a[0], a[1], b[0], b[1]);
  return 620;
}

const CABIN_PRICE_MULT: Record<string, number> = {
  ECO: 1,
  PEC: 1.55,
  BUS: 2.65,
  FST: 4.2,
};

/**
 * Generates low-fare nearby neighboring-country international route suggestions
 * analyzed from the origin airport's country & real great-circle distance.
 */
export function buildNearbyCountrySuggestions(params: {
  origin: string;
  destination?: string;
  originCountryCode?: string | null;
  destCountryCode?: string | null;
  cabinClass?: string;
  maxItems?: number;
  runtimeCache?: Map<string, string>;
}): NearbyCountryFlightSuggestion[] {
  const orig = (params.origin || '').trim().toUpperCase().slice(0, 3);
  const dest = (params.destination || '').trim().toUpperCase().slice(0, 3);
  if (!orig) return [];

  const oCc = resolveAirportCountryCode(orig, params.originCountryCode, params.runtimeCache);
  if (!oCc) return [];

  const originMeta = findAirportByCode(orig);
  const originCity = originMeta?.city || orig;
  const neighbors = getNeighborCountryCodes(oCc);
  if (neighbors.length === 0) return [];

  const cabinMult = CABIN_PRICE_MULT[(params.cabinClass || 'ECO').toUpperCase()] ?? 1;
  const maxItems = Math.max(3, Math.min(10, params.maxItems ?? 8));
  const homeCarriers = getAirlinesForCountry(oCc, 2);

  const candidates: Array<NearbyCountryFlightSuggestion & { sortScore: number }> = [];
  const usedDestCountries = new Set<string>();
  const usedDestCodes = new Set<string>([orig, dest]);

  for (let i = 0; i < neighbors.length; i++) {
    const nCc = neighbors[i];
    if (nCc === oCc || usedDestCountries.has(nCc)) continue;

    const hubCodes = KNOWN_HUBS_BY_COUNTRY[nCc] ?? [];
    const fallbackAirport = IATA_AIRPORTS.find(
      (a) =>
        (a.countryCode || '').toUpperCase() === nCc &&
        !usedDestCodes.has(a.code) &&
        Boolean(AIRPORT_COORDINATES[a.code]),
    );
    const targetCode =
      hubCodes.find((c) => !usedDestCodes.has(c) && findAirportByCode(c) && Boolean(AIRPORT_COORDINATES[c])) ||
      fallbackAirport?.code;
    if (!targetCode) continue;

    const targetMeta = findAirportByCode(targetCode);
    if (!targetMeta) continue;

    usedDestCountries.add(nCc);
    usedDestCodes.add(targetCode);

    const distanceKm = getAirportDistanceSafe(orig, targetCode);
    const durationMinutes = Math.max(45, Math.round(32 + distanceKm / 12.2));
    const lowestFare = Math.round(estimateShortHaulBaseFare(distanceKm, false) * cabinMult);

    const neighborCarriers = getAirlinesForCountry(nCc, 1);
    const carrier = neighborCarriers[0] || homeCarriers[0];
    const airlineCode = carrier ? carrier.code.toUpperCase() : 'LH';
    const airlineName = carrier ? carrier.name : 'International Carrier';

    const countryName = targetMeta.country || getCountryNameFromCode(nCc);
    const isBothEu = isEuMemberCountry(oCc) && isEuMemberCountry(nCc);
    candidates.push({
      origin: orig,
      originCity,
      originCountryCode: oCc,
      destination: targetCode,
      destinationCity: targetMeta.city,
      destinationAirport: targetMeta.name,
      destinationCountry: countryName,
      destinationCountryCode: nCc,
      distanceKm,
      durationMinutes,
      lowestFare,
      currency: 'USD',
      airlineCode,
      airlineName,
      reasonLabel: isBothEu ? 'EU Corridor · Low Fare' : distanceKm <= 850 ? 'Nearby · Low Fare' : 'Regional Hub',
      isNeighborCountry: true,
      sortScore: lowestFare * 0.7 + distanceKm * 0.04,
    });
  }

  candidates.sort((a, b) => a.sortScore - b.sortScore);
  return candidates.slice(0, maxItems).map(({ sortScore: _ignore, ...rest }) => rest);
}

/**
 * Helper used to quickly choose a safe connecting hub within a country or its neighbors.
 */
export function pickCountryHub(
  countryCode: string | null | undefined,
  origin: string,
  destination: string,
  exclude: string[] = [],
): string {
  const cc = (countryCode || '').trim().toUpperCase();
  const excluded = new Set([origin.toUpperCase(), destination.toUpperCase(), ...exclude.map((c) => c.toUpperCase())]);
  const hubs = KNOWN_HUBS_BY_COUNTRY[cc] ?? [];
  for (const h of hubs) {
    if (!excluded.has(h)) return h;
  }
  const neighbors = getNeighborCountryCodes(cc);
  for (const nCc of neighbors) {
    for (const h of KNOWN_HUBS_BY_COUNTRY[nCc] ?? []) {
      if (!excluded.has(h)) return h;
    }
  }
  for (const fallback of ['FRA', 'IST', 'DXB', 'DOH', 'SIN', 'LHR']) {
    if (!excluded.has(fallback)) return fallback;
  }
  return 'FRA';
}
