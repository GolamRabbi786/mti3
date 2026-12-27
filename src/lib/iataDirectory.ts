import type { AirportLocation } from './types.ts';

export interface IataAirline {
  code: string;
  prefix3?: string;
  icao: string;
  name: string;
  country: string;
  countryCode: string;
  alliance?: 'Star Alliance' | 'oneworld' | 'SkyTeam' | 'Independent';
  iataMember?: boolean;
}

export interface IataAirportEntry extends AirportLocation {
  countryCode: string;
  airlines: string[];
  region: 'Bangladesh' | 'Middle East' | 'South Asia' | 'Asia Pacific' | 'Europe' | 'Americas' | 'Africa';
}

export interface HotelDestinationEntry {
  city: string;
  country: string;
  countryCode: string;
  airportCode: string;
  popularAreas: string;
  region: 'Bangladesh' | 'Middle East' | 'South Asia' | 'Asia Pacific' | 'Europe' | 'Americas' | 'Africa';
}

const COUNTRY_SEARCH_ALIASES: Record<string, string[]> = {
  'türkiye': ['turkey', 'turkiye'],
  'turkey': ['türkiye', 'turkiye'],
  'chinese taipei': ['taiwan', 'roc'],
  'taiwan': ['chinese taipei', 'roc'],
  'hong kong (sar)': ['hong kong', 'hk'],
  'hong kong': ['hong kong (sar)', 'hk'],
  'macao (sar)': ['macau', 'macao'],
  'viet nam': ['vietnam'],
  'vietnam': ['viet nam'],
  'czechia': ['czech republic'],
  'czech republic': ['czechia'],
  'united arab emirates': ['uae', 'dubai', 'abu dhabi'],
  'united kingdom': ['uk', 'britain', 'england', 'great britain'],
  'united states': ['usa', 'us', 'america'],
  'south korea': ['korea', 'republic of korea'],
  'north korea': ['dprk'],
  'russia': ['russian federation'],
};

function getCountrySearchVariants(country: string): string[] {
  const lower = (country || '').toLowerCase();
  const aliases = COUNTRY_SEARCH_ALIASES[lower] || [];
  return [lower, ...aliases];
}

export function countryCodeToFlag(countryCode: string): string {
  const code = (countryCode || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '🌐';
  return String.fromCodePoint(...[...code].map((c) => 127397 + c.charCodeAt(0)));
}

export function getFlagImageUrl(countryCode: string): string {
  const code = (countryCode || '').trim().toLowerCase();
  if (!/^[a-z]{2}$/.test(code)) return '';
  return `https://flagcdn.com/w40/${code}.png`;
}

const LOCAL_SVG_AIRLINE_CODES = new Set(['2A']);

const LOCAL_PNG_ONLY_AIRLINE_CODES = new Set(['3L', '7L', 'FD', 'PF', 'QP', 'QZ', 'VF', 'Z2']);

export const LOCAL_AIRLINE_LOGO_CODES = new Set([
  '2A', '3K', '3L', '3U', '4Y', '5J', '6E', '7C', '7L', 'AA', 'AC', 'AD', 'AF', 'AI',
  'AK', 'AM', 'AT', 'AV', 'AY', 'AZ', 'B2', 'BA', 'BG', 'BI', 'BL', 'BR', 'BS', 'BT',
  'BX', 'CA', 'CI', 'CM', 'CX', 'CZ', 'D7', 'DD', 'DE', 'DL', 'DR', 'DY', 'EI', 'EK',
  'ER', 'ET', 'EW', 'EY', 'F3', 'FB', 'FD', 'FI', 'FJ', 'FM', 'FR', 'FY', 'FZ', 'G3',
  'G9', 'GA', 'GF', 'GK', 'GP', 'GS', 'HO', 'HU', 'HX', 'HY', 'IB', 'ID', 'IX', 'J2',
  'J9', 'JL', 'JT', 'JU', 'JX', 'K6', 'KB', 'KC', 'KE', 'KL', 'KQ', 'KR', 'KU', 'LA',
  'LH', 'LJ', 'LO', 'LX', 'LY', 'ME', 'MF', 'MH', 'MM', 'MS', 'MU', 'NH', 'NP', 'NZ',
  'OD', 'OK', 'OS', 'OV', 'OZ', 'PA', 'PC', 'PD', 'PF', 'PG', 'PK', 'PR', 'PS', 'QF',
  'QG', 'QH', 'QP', 'QR', 'QZ', 'RJ', 'RO', 'RX', 'S7', 'SA', 'SC', 'SG', 'SK', 'SL',
  'SM', 'SN', 'SQ', 'SU', 'SV', 'TA', 'TG', 'TK', 'TP', 'TR', 'TS', 'TW', 'U2', 'UA',
  'UK', 'UL', 'UO', 'VA', 'VF', 'VJ', 'VN', 'VQ', 'VS', 'W2', 'W6', 'WE', 'WS', 'WY',
  'XQ', 'XY', 'Z2', 'ZE', 'ZH',
]);

export function hasLocalAirlineLogo(code: string): boolean {
  const clean = (code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return LOCAL_AIRLINE_LOGO_CODES.has(clean);
}

export function hasLocalSvgAirlineLogo(code: string): boolean {
  const clean = (code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return LOCAL_AIRLINE_LOGO_CODES.has(clean) && !LOCAL_PNG_ONLY_AIRLINE_CODES.has(clean);
}

export function getAirlineLogoPaths(code: string): {
  local: string;
  localSvg: string;
  cdnPrimary: string;
  cdnSecondary: string;
} {
  const clean = (code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const ext = LOCAL_SVG_AIRLINE_CODES.has(clean) ? 'svg' : 'png';
  const isAirAstra = clean === '2A';
  return {
    local: `/assets/airlines/${clean}.${ext}`,
    localSvg: `/assets/airlines/${clean}.svg`,
    cdnPrimary: isAirAstra
      ? `/assets/airlines/2A.svg`
      : `https://assets.duffel.com/img/airlines/for-light-background/full-color-logo/${clean}.svg`,
    cdnSecondary: isAirAstra ? `/assets/airlines/2A.svg` : `https://pics.avs.io/400/400/${clean}.png`,
  };
}

// Complete Official IATA Member Airlines Registry (386 IATA Members) + Domestic/Partner LCC Carriers
export const IATA_AIRLINES: IataAirline[] = [
  { code: 'BG', prefix3: '997', icao: 'BBC', name: 'Biman Bangladesh Airlines', country: 'Bangladesh', countryCode: 'BD', alliance: 'Independent', iataMember: true },
  { code: 'BS', prefix3: '779', icao: 'UBG', name: 'US-Bangla Airlines', country: 'Bangladesh', countryCode: 'BD', alliance: 'Independent', iataMember: true },
  { code: 'VQ', icao: 'NVQ', name: 'NOVOAIR', country: 'Bangladesh', countryCode: 'BD', alliance: 'Independent', iataMember: false },
  { code: '2A', prefix3: '610', icao: 'AWA', name: 'Air Astra', country: 'Bangladesh', countryCode: 'BD', alliance: 'Independent', iataMember: true },
  { code: 'EK', prefix3: '176', icao: 'UAE', name: 'Emirates', country: 'United Arab Emirates', countryCode: 'AE', alliance: 'Independent', iataMember: true },
  { code: 'QR', prefix3: '157', icao: 'QTR', name: 'Qatar Airways', country: 'Qatar', countryCode: 'QA', alliance: 'oneworld', iataMember: true },
  { code: 'EY', prefix3: '607', icao: 'ETD', name: 'Etihad Airways', country: 'United Arab Emirates', countryCode: 'AE', alliance: 'Independent', iataMember: true },
  { code: 'SV', prefix3: '065', icao: 'SVA', name: 'Saudi Arabian Airlines', country: 'Saudi Arabia', countryCode: 'SA', alliance: 'SkyTeam', iataMember: true },
  { code: 'SQ', prefix3: '618', icao: 'SIA', name: 'Singapore Airlines', country: 'Singapore', countryCode: 'SG', alliance: 'Star Alliance', iataMember: true },
  { code: 'TK', prefix3: '235', icao: 'THY', name: 'Turkish Airlines', country: 'Türkiye', countryCode: 'TR', alliance: 'Star Alliance', iataMember: true },
  { code: 'MH', prefix3: '232', icao: 'MAS', name: 'Malaysia Airlines', country: 'Malaysia', countryCode: 'MY', alliance: 'oneworld', iataMember: true },
  { code: 'TG', prefix3: '217', icao: 'THA', name: 'Thai Airways International', country: 'Thailand', countryCode: 'TH', alliance: 'Star Alliance', iataMember: true },
  { code: 'BA', prefix3: '125', icao: 'BAW', name: 'British Airways', country: 'United Kingdom', countryCode: 'GB', alliance: 'oneworld', iataMember: true },
  { code: 'LH', prefix3: '220', icao: 'DLH', name: 'Lufthansa', country: 'Germany', countryCode: 'DE', alliance: 'Star Alliance', iataMember: true },
  { code: 'AF', prefix3: '057', icao: 'AFR', name: 'Air France', country: 'France', countryCode: 'FR', alliance: 'SkyTeam', iataMember: true },
  { code: 'KL', prefix3: '074', icao: 'KLM', name: 'KLM', country: 'Netherlands', countryCode: 'NL', alliance: 'SkyTeam', iataMember: true },
  { code: 'AA', prefix3: '001', icao: 'AAL', name: 'American Airlines', country: 'United States', countryCode: 'US', alliance: 'oneworld', iataMember: true },
  { code: 'DL', prefix3: '006', icao: 'DAL', name: 'Delta Air Lines', country: 'United States', countryCode: 'US', alliance: 'SkyTeam', iataMember: true },
  { code: 'UA', prefix3: '016', icao: 'UAL', name: 'United Airlines', country: 'United States', countryCode: 'US', alliance: 'Star Alliance', iataMember: true },
  { code: 'AI', prefix3: '098', icao: 'AIC', name: 'Air India', country: 'India', countryCode: 'IN', alliance: 'Star Alliance', iataMember: true },
  { code: '6E', prefix3: '312', icao: 'IGO', name: 'IndiGo', country: 'India', countryCode: 'IN', alliance: 'Independent', iataMember: true },
  { code: 'UL', prefix3: '603', icao: 'ALK', name: 'SriLankan Airlines', country: 'Sri Lanka', countryCode: 'LK', alliance: 'oneworld', iataMember: true },
  { code: 'CX', prefix3: '160', icao: 'CPA', name: 'Cathay Pacific', country: 'Hong Kong (SAR)', countryCode: 'HK', alliance: 'oneworld', iataMember: true },
  { code: 'JL', prefix3: '131', icao: 'JAL', name: 'Japan Airlines', country: 'Japan', countryCode: 'JP', alliance: 'oneworld', iataMember: true },
  { code: 'NH', prefix3: '205', icao: 'ANA', name: 'ANA', country: 'Japan', countryCode: 'JP', alliance: 'Star Alliance', iataMember: true },
  { code: 'KE', prefix3: '180', icao: 'KAL', name: 'Korean Air', country: 'South Korea', countryCode: 'KR', alliance: 'SkyTeam', iataMember: true },
  { code: 'QF', prefix3: '081', icao: 'QFA', name: 'Qantas', country: 'Australia', countryCode: 'AU', alliance: 'oneworld', iataMember: true },
  { code: 'RQ', prefix3: '384', icao: 'KMF', name: 'Kam Air', country: 'Afghanistan', countryCode: 'AF', alliance: 'Independent', iataMember: true },
  { code: 'AH', prefix3: '124', icao: 'DAH', name: 'Air Algérie', country: 'Algeria', countryCode: 'DZ', alliance: 'Independent', iataMember: true },
  { code: 'SF', prefix3: '515', icao: 'DTH', name: 'Domestic Airlines', country: 'Algeria', countryCode: 'DZ', alliance: 'Independent', iataMember: true },
  { code: 'DT', prefix3: '118', icao: 'DTA', name: 'TAAG Angola Airlines', country: 'Angola', countryCode: 'AO', alliance: 'Independent', iataMember: true },
  { code: 'AR', prefix3: '044', icao: 'ARG', name: 'Aerolineas Argentinas', country: 'Argentina', countryCode: 'AR', alliance: 'SkyTeam', iataMember: true },
  { code: 'WJ', prefix3: '974', icao: 'JES', name: 'JetSMART Argentina', country: 'Argentina', countryCode: 'AR', alliance: 'Independent', iataMember: true },
  { code: 'FC', prefix3: '441', icao: 'FC', name: 'Link Airways', country: 'Australia', countryCode: 'AU', alliance: 'Independent', iataMember: true },
  { code: 'ON', prefix3: '123', icao: 'RON', name: 'Nauru Airlines', country: 'Australia', countryCode: 'AU', alliance: 'Independent', iataMember: true },
  { code: 'VA', prefix3: '795', icao: 'VAU', name: 'Virgin Australia', country: 'Australia', countryCode: 'AU', alliance: 'Independent', iataMember: true },
  { code: 'OS', prefix3: '257', icao: 'AUA', name: 'Austrian', country: 'Austria', countryCode: 'AT', alliance: 'Star Alliance', iataMember: true },
  { code: 'J2', prefix3: '771', icao: 'AHY', name: 'Azerbaijan Airlines', country: 'Azerbaijan', countryCode: 'AZ', alliance: 'Independent', iataMember: true },
  { code: '7L', prefix3: '501', icao: 'AZG', name: 'Silk Way West Airlines', country: 'Azerbaijan', countryCode: 'AZ', alliance: 'Independent', iataMember: true },
  { code: 'UP', prefix3: '111', icao: 'BHS', name: 'Bahamasair', country: 'Bahamas', countryCode: 'BS', alliance: 'Independent', iataMember: true },
  { code: 'ES*', prefix3: '155', icao: 'DHX', name: 'DHL Air (Bahrain)', country: 'Bahrain', countryCode: 'BH', alliance: 'Independent', iataMember: true },
  { code: 'GF', prefix3: '072', icao: 'GFA', name: 'Gulf Air', country: 'Bahrain', countryCode: 'BH', alliance: 'Independent', iataMember: true },
  { code: 'B2', icao: 'BRU', name: 'Belavia Belarusian Airlines', country: 'Belarus', countryCode: 'BY', alliance: 'Independent', iataMember: true },
  { code: '3V', prefix3: '756', icao: 'TAY', name: 'ASL Airlines Belgium', country: 'Belgium', countryCode: 'BE', alliance: 'Independent', iataMember: true },
  { code: 'SN', prefix3: '082', icao: 'BEL', name: 'Brussels Airlines', country: 'Belgium', countryCode: 'BE', alliance: 'Star Alliance', iataMember: true },
  { code: 'X7', prefix3: '744', icao: 'CHG', name: 'Challenge Airlines (BE)', country: 'Belgium', countryCode: 'BE', alliance: 'Independent', iataMember: true },
  { code: 'KB', prefix3: '787', icao: 'DRK', name: 'Drukair - Royal Bhutan Airlines', country: 'Bhutan', countryCode: 'BT', alliance: 'Independent', iataMember: true },
  { code: 'OB', prefix3: '930', icao: 'BOV', name: 'BoA Boliviana de Aviacion', country: 'Bolivia', countryCode: 'BO', alliance: 'Independent', iataMember: true },
  { code: 'BP', prefix3: '636', icao: 'BOT', name: 'Air Botswana', country: 'Botswana', countryCode: 'BW', alliance: 'Independent', iataMember: true },
  { code: 'AD', prefix3: '577', icao: 'AZU', name: 'Azul Brazilian Airlines', country: 'Brazil', countryCode: 'BR', alliance: 'Independent', iataMember: true },
  { code: 'G3', prefix3: '127', icao: 'GLO', name: 'GOL Linhas Aereas', country: 'Brazil', countryCode: 'BR', alliance: 'Independent', iataMember: true },
  { code: 'JJ', prefix3: '957', icao: 'TAM', name: 'LATAM Airlines Brasil', country: 'Brazil', countryCode: 'BR', alliance: 'Independent', iataMember: true },
  { code: 'M3', prefix3: '549', icao: 'LTG', name: 'LATAM Cargo Brasil', country: 'Brazil', countryCode: 'BR', alliance: 'Independent', iataMember: true },
  { code: 'BI', prefix3: '672', icao: 'RBA', name: 'Royal Brunei', country: 'Brunei', countryCode: 'BN', alliance: 'Independent', iataMember: true },
  { code: 'FB', prefix3: '623', icao: 'LZB', name: 'Bulgaria Air', country: 'Bulgaria', countryCode: 'BG', alliance: 'Independent', iataMember: true },
  { code: '3E', icao: 'EAF', name: 'Electra Airways', country: 'Bulgaria', countryCode: 'BG', alliance: 'Independent', iataMember: true },
  { code: 'F6*', icao: 'VAW', name: 'Fly2Sky', country: 'Bulgaria', countryCode: 'BG', alliance: 'Independent', iataMember: true },
  { code: 'K6', prefix3: '188', icao: 'KHV', name: 'Air Cambodia', country: 'Cambodia', countryCode: 'KH', alliance: 'Independent', iataMember: true },
  { code: 'KR', prefix3: '733', icao: 'KME', name: 'Cambodia Airways', country: 'Cambodia', countryCode: 'KH', alliance: 'Independent', iataMember: true },
  { code: 'QC', prefix3: '040', icao: 'CRC', name: 'Camair-Co', country: 'Cameroon', countryCode: 'CM', alliance: 'Independent', iataMember: true },
  { code: 'AC', prefix3: '014', icao: 'ACA', name: 'Air Canada', country: 'Canada', countryCode: 'CA', alliance: 'Star Alliance', iataMember: true },
  { code: 'TS', prefix3: '649', icao: 'TSC', name: 'Air Transat', country: 'Canada', countryCode: 'CA', alliance: 'Independent', iataMember: true },
  { code: 'W8', prefix3: '489', icao: 'CJT', name: 'Cargojet Airways', country: 'Canada', countryCode: 'CA', alliance: 'Independent', iataMember: true },
  { code: 'PD', prefix3: '451', icao: 'POE', name: 'Porter Airlines', country: 'Canada', countryCode: 'CA', alliance: 'Independent', iataMember: true },
  { code: 'WS', prefix3: '838', icao: 'WJA', name: 'WestJet', country: 'Canada', countryCode: 'CA', alliance: 'Independent', iataMember: true },
  { code: 'JA', prefix3: '973', icao: 'JAT', name: 'JetSMART Chile', country: 'Chile', countryCode: 'CL', alliance: 'Independent', iataMember: true },
  { code: 'LA', prefix3: '045', icao: 'LAN', name: 'LATAM Airlines Group', country: 'Chile', countryCode: 'CL', alliance: 'Independent', iataMember: true },
  { code: 'UC', prefix3: '145', icao: 'LCO', name: 'LATAM Cargo Chile', country: 'Chile', countryCode: 'CL', alliance: 'Independent', iataMember: true },
  { code: 'H2', prefix3: '605', icao: 'SKU', name: 'SKY Airline', country: 'Chile', countryCode: 'CL', alliance: 'Independent', iataMember: true },
  { code: '9H', prefix3: '856', icao: 'CGN', name: 'Air Changan', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'CA', prefix3: '999', icao: 'CCA', name: 'Air China', country: 'China', countryCode: 'CN', alliance: 'Star Alliance', iataMember: true },
  { code: 'GT', prefix3: '730', icao: 'CGH', name: 'Air Guilin', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'JD', prefix3: '898', icao: 'CBJ', name: 'Capital Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'EU', prefix3: '811', icao: 'UEA', name: 'Chengdu Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'CK', prefix3: '112', icao: 'CKK', name: 'China Cargo Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'MU', prefix3: '781', icao: 'CES', name: 'China Eastern', country: 'China', countryCode: 'CN', alliance: 'SkyTeam', iataMember: true },
  { code: 'G5', prefix3: '987', icao: 'HXA', name: 'China Express Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'CF', prefix3: '804', icao: 'CYZ', name: 'China Postal Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'CZ', prefix3: '784', icao: 'CSN', name: 'China Southern Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'KN', prefix3: '822', icao: 'CUA', name: 'China United Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'FU', prefix3: '666', icao: 'FZA', name: 'Fuzhou Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'GX', prefix3: '872', icao: 'CBG', name: 'GX Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'HU', prefix3: '880', icao: 'CHH', name: 'Hainan Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'NS', prefix3: '836', icao: 'HBH', name: 'Hebei Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'JG', prefix3: '619', icao: 'JDL', name: 'JD Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'HO', prefix3: '018', icao: 'DKH', name: 'Juneyao Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'KY', prefix3: '833', icao: 'KNA', name: 'Kunming Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'GJ', prefix3: '891', icao: 'CDC', name: 'Loong Air', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: '8L', prefix3: '859', icao: 'LKE', name: 'Lucky Air', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'BK', prefix3: '866', icao: 'OKA', name: 'Okay Airways', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'QW', prefix3: '912', icao: 'QDA', name: 'Qingdao Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'DR', prefix3: '299', icao: 'RLH', name: 'Ruili Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'O3', prefix3: '921', icao: 'CSS', name: 'SF Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'SC', prefix3: '324', icao: 'CDG', name: 'Shandong Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'FM', prefix3: '774', icao: 'CSH', name: 'Shanghai Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'ZH', prefix3: '479', icao: 'CSZ', name: 'Shenzhen Airlines', country: 'China', countryCode: 'CN', alliance: 'Star Alliance', iataMember: true },
  { code: '3U', prefix3: '876', icao: 'CSC', name: 'Sichuan Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'Y8', prefix3: '871', icao: 'YZR', name: 'Suparna Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'GS', prefix3: '826', icao: 'GCR', name: 'Tianjin Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'UQ', prefix3: '886', icao: 'CUH', name: 'Urumqi Air', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'PN', prefix3: '847', icao: 'CHB', name: 'West Air', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'MF', prefix3: '731', icao: 'CXA', name: 'Xiamen Airlines', country: 'China', countryCode: 'CN', alliance: 'SkyTeam', iataMember: true },
  { code: 'TV', prefix3: '088', icao: 'TBA', name: 'Xizang Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'YG', prefix3: '860', icao: 'HYT', name: 'YTO Cargo Airlines', country: 'China', countryCode: 'CN', alliance: 'Independent', iataMember: true },
  { code: 'CI', prefix3: '297', icao: 'CAL', name: 'China Airlines', country: 'Chinese Taipei', countryCode: 'TW', alliance: 'SkyTeam', iataMember: true },
  { code: 'BR', prefix3: '695', icao: 'EVA', name: 'EVA Air', country: 'Chinese Taipei', countryCode: 'TW', alliance: 'Star Alliance', iataMember: true },
  { code: 'AE', prefix3: '803', icao: 'MDA', name: 'Mandarin Airlines', country: 'Chinese Taipei', countryCode: 'TW', alliance: 'Independent', iataMember: true },
  { code: 'JX', prefix3: '189', icao: 'SJX', name: 'STARLUX Airlines', country: 'Chinese Taipei', countryCode: 'TW', alliance: 'Independent', iataMember: true },
  { code: 'B7', prefix3: '525', icao: 'UIA', name: 'UNI AIR', country: 'Chinese Taipei', countryCode: 'TW', alliance: 'Independent', iataMember: true },
  { code: 'P5', icao: 'RPB', name: 'Aero Republica', country: 'Colombia', countryCode: 'CO', alliance: 'Independent', iataMember: true },
  { code: 'AV', prefix3: '134', icao: 'AVA', name: 'Avianca', country: 'Colombia', countryCode: 'CO', alliance: 'Star Alliance', iataMember: true },
  { code: 'VE', prefix3: '246', icao: 'EFY', name: 'Clic Air', country: 'Colombia', countryCode: 'CO', alliance: 'Independent', iataMember: true },
  { code: 'J6', prefix3: '984', icao: 'JEC', name: 'JetSMART Colombia', country: 'Colombia', countryCode: 'CO', alliance: 'Independent', iataMember: true },
  { code: '4C', prefix3: '035', icao: 'ARE', name: 'LATAM Airlines Colombia', country: 'Colombia', countryCode: 'CO', alliance: 'Independent', iataMember: true },
  { code: 'LR', prefix3: '133', icao: 'LRC', name: 'Avianca Costa Rica', country: 'Costa Rica', countryCode: 'CR', alliance: 'Independent', iataMember: true },
  { code: 'OU', prefix3: '831', icao: 'CTN', name: 'Croatia Airlines', country: 'Croatia', countryCode: 'HR', alliance: 'Star Alliance', iataMember: true },
  { code: 'CU', prefix3: '136', icao: 'CUB', name: 'Cubana', country: 'Cuba', countryCode: 'CU', alliance: 'Independent', iataMember: true },
  { code: 'CY', prefix3: '078', icao: 'CYP', name: 'Cyprus Airways', country: 'Cyprus', countryCode: 'CY', alliance: 'Independent', iataMember: true },
  { code: 'U8', prefix3: '034', icao: 'CYF', name: 'TUS Airways', country: 'Cyprus', countryCode: 'CY', alliance: 'Independent', iataMember: true },
  { code: 'QS', prefix3: '797', icao: 'TVS', name: 'Smartwings', country: 'Czechia', countryCode: 'CZ', alliance: 'Independent', iataMember: true },
  { code: 'W2', prefix3: '365', icao: 'FXT', name: 'FlexFlight', country: 'Denmark', countryCode: 'DK', alliance: 'Independent', iataMember: true },
  { code: 'JP*', icao: 'JTD', name: 'Jettime', country: 'Denmark', countryCode: 'DK', alliance: 'Independent', iataMember: true },
  { code: 'DM', prefix3: '181', icao: 'DWI', name: 'Arajet', country: 'Dominican Republic', countryCode: 'DO', alliance: 'Independent', iataMember: true },
  { code: '2K', prefix3: '547', icao: 'GLG', name: 'Avianca Ecuador', country: 'Ecuador', countryCode: 'EC', alliance: 'Independent', iataMember: true },
  { code: 'XL', prefix3: '462', icao: 'LNE', name: 'LATAM Airlines Ecuador', country: 'Ecuador', countryCode: 'EC', alliance: 'Independent', iataMember: true },
  { code: 'SM', prefix3: '381', icao: 'MSC', name: 'Air Cairo', country: 'Egypt', countryCode: 'EG', alliance: 'Independent', iataMember: true },
  { code: 'UJ', prefix3: '110', icao: 'LMU', name: 'AlMasria Universal Airlines', country: 'Egypt', countryCode: 'EG', alliance: 'Independent', iataMember: true },
  { code: 'MS', prefix3: '077', icao: 'MSR', name: 'Egyptair', country: 'Egypt', countryCode: 'EG', alliance: 'Star Alliance', iataMember: true },
  { code: 'NP', prefix3: '325', icao: 'NIA', name: 'Nile Air', country: 'Egypt', countryCode: 'EG', alliance: 'Independent', iataMember: true },
  { code: 'UF', prefix3: '505', icao: 'PER', name: 'PAS', country: 'Egypt', countryCode: 'EG', alliance: 'Independent', iataMember: true },
  { code: '4S', icao: 'RSX', name: 'Red Sea Airlines', country: 'Egypt', countryCode: 'EG', alliance: 'Independent', iataMember: true },
  { code: 'NE', prefix3: '477', icao: 'NMA', name: 'flyplus Airlines', country: 'Egypt', countryCode: 'EG', alliance: 'Independent', iataMember: true },
  { code: 'TA', prefix3: '202', icao: 'TAI', name: 'TACA', country: 'El Salvador', countryCode: 'SV', alliance: 'Independent', iataMember: true },
  { code: 'ET', prefix3: '071', icao: 'ETH', name: 'Ethiopian Airlines', country: 'Ethiopia', countryCode: 'ET', alliance: 'Star Alliance', iataMember: true },
  { code: 'RC', prefix3: '767', icao: 'FLI', name: 'Atlantic Airways', country: 'Faroe Islands', countryCode: 'FO', alliance: 'Independent', iataMember: true },
  { code: 'FJ', prefix3: '260', icao: 'FJI', name: 'Fiji Airways', country: 'Fiji', countryCode: 'FJ', alliance: 'oneworld', iataMember: true },
  { code: 'AY', prefix3: '105', icao: 'FIN', name: 'Finnair', country: 'Finland', countryCode: 'FI', alliance: 'oneworld', iataMember: true },
  { code: 'N7', icao: 'FCM', name: 'Norra', country: 'Finland', countryCode: 'FI', alliance: 'Independent', iataMember: true },
  { code: 'GP', prefix3: '275', icao: 'RIV', name: 'APG Airlines', country: 'France', countryCode: 'FR', alliance: 'Independent', iataMember: true },
  { code: '5O', prefix3: '558', icao: 'FPO', name: 'ASL Airlines France', country: 'France', countryCode: 'FR', alliance: 'Independent', iataMember: true },
  { code: 'UU', prefix3: '760', icao: 'REU', name: 'Air Austral', country: 'France', countryCode: 'FR', alliance: 'Independent', iataMember: true },
  { code: 'XK', prefix3: '146', icao: 'CCM', name: 'Air Corsica', country: 'France', countryCode: 'FR', alliance: 'Independent', iataMember: true },
  { code: '8R', prefix3: '948', icao: 'AIA', name: 'Amelia', country: 'France', countryCode: 'FR', alliance: 'Independent', iataMember: true },
  { code: 'CE', prefix3: '980', icao: 'CLG', name: 'Chalair', country: 'France', countryCode: 'FR', alliance: 'Independent', iataMember: true },
  { code: 'SS', prefix3: '923', icao: 'CRL', name: 'Corsair International', country: 'France', countryCode: 'FR', alliance: 'Independent', iataMember: true },
  { code: 'BF', prefix3: '396', icao: 'FBU', name: 'French Bee', country: 'France', countryCode: 'FR', alliance: 'Independent', iataMember: true },
  { code: 'B0', prefix3: '002', icao: 'DJT', name: 'La Compagnie', country: 'France', countryCode: 'FR', alliance: 'Independent', iataMember: true },
  { code: 'VT', prefix3: '135', icao: 'VTA', name: 'Air Tahiti', country: 'French Polynesia', countryCode: 'PF', alliance: 'Independent', iataMember: true },
  { code: 'TN', prefix3: '244', icao: 'THT', name: 'Air Tahiti Nui', country: 'French Polynesia', countryCode: 'PF', alliance: 'Independent', iataMember: true },
  { code: 'J7', prefix3: '277', icao: 'ABS', name: 'FlyGabon', country: 'Gabon', countryCode: 'GA', alliance: 'Independent', iataMember: true },
  { code: 'D4', prefix3: '330', icao: 'GEL', name: 'Airline GEO SKY', country: 'Georgia', countryCode: 'GE', alliance: 'Independent', iataMember: true },
  { code: 'A9', prefix3: '606', icao: 'TGZ', name: 'Georgian Airways', country: 'Georgia', countryCode: 'GE', alliance: 'Independent', iataMember: true },
  { code: 'DE', prefix3: '881', icao: 'CFG', name: 'Condor', country: 'Germany', countryCode: 'DE', alliance: 'Independent', iataMember: true },
  { code: '4Y', prefix3: '693', icao: 'OCN', name: 'Discover Airlines', country: 'Germany', countryCode: 'DE', alliance: 'Independent', iataMember: true },
  { code: 'QY', prefix3: '615', icao: 'BCS', name: 'European Air Transport', country: 'Germany', countryCode: 'DE', alliance: 'Independent', iataMember: true },
  { code: 'EW', prefix3: '104', icao: 'EWG', name: 'Eurowings', country: 'Germany', countryCode: 'DE', alliance: 'Independent', iataMember: true },
  { code: 'ZQ', prefix3: '944', icao: 'GER', name: 'German Airways', country: 'Germany', countryCode: 'DE', alliance: 'Independent', iataMember: true },
  { code: 'HR*', prefix3: '169', icao: 'HHN', name: 'Hahnair', country: 'Germany', countryCode: 'DE', alliance: 'Independent', iataMember: true },
  { code: 'LH', prefix3: '020', icao: 'GEC', name: 'Lufthansa Cargo', country: 'Germany', countryCode: 'DE', alliance: 'Independent', iataMember: true },
  { code: 'VL', prefix3: '448', icao: 'LHX', name: 'Lufthansa City Airlines', country: 'Germany', countryCode: 'DE', alliance: 'Independent', iataMember: true },
  { code: 'CL', prefix3: '683', icao: 'CLH', name: 'Lufthansa CityLine', country: 'Germany', countryCode: 'DE', alliance: 'Independent', iataMember: true },
  { code: 'X3', prefix3: '617', icao: 'TUI', name: 'TUIfly', country: 'Germany', countryCode: 'DE', alliance: 'Independent', iataMember: true },
  { code: 'AW', prefix3: '394', icao: 'AFW', name: 'Africa World Airlines', country: 'Ghana', countryCode: 'GH', alliance: 'Independent', iataMember: true },
  { code: 'A3', prefix3: '390', icao: 'AEE', name: 'Aegean Airlines', country: 'Greece', countryCode: 'GR', alliance: 'Star Alliance', iataMember: true },
  { code: 'BZ', prefix3: '404', icao: 'BBG', name: 'Blue Bird Airways', country: 'Greece', countryCode: 'GR', alliance: 'Independent', iataMember: true },
  { code: 'O8', prefix3: '500', icao: 'MTO', name: 'Marathon Airlines', country: 'Greece', countryCode: 'GR', alliance: 'Independent', iataMember: true },
  { code: 'OA', prefix3: '050', icao: 'OAL', name: 'Olympic Air', country: 'Greece', countryCode: 'GR', alliance: 'Independent', iataMember: true },
  { code: 'GQ', prefix3: '633', icao: 'SEH', name: 'Sky express', country: 'Greece', countryCode: 'GR', alliance: 'Independent', iataMember: true },
  { code: 'GL', prefix3: '631', icao: 'GRL', name: 'Air Greenland', country: 'Greenland', countryCode: 'GL', alliance: 'Independent', iataMember: true },
  { code: 'TX', prefix3: '427', icao: 'FWI', name: 'Air Caraibes', country: 'Guadeloupe', countryCode: 'GP', alliance: 'Independent', iataMember: true },
  { code: '5U', prefix3: '411', icao: 'TGU', name: 'TAG Airlines', country: 'Guatemala', countryCode: 'GT', alliance: 'Independent', iataMember: true },
  { code: 'LD', prefix3: '288', icao: 'AHK', name: 'Air Hong Kong', country: 'Hong Kong (SAR)', countryCode: 'HK', alliance: 'Independent', iataMember: true },
  { code: 'HB', prefix3: '283', icao: 'HGB', name: 'Greater Bay Airlines', country: 'Hong Kong (SAR)', countryCode: 'HK', alliance: 'Independent', iataMember: true },
  { code: 'RH', prefix3: '828', icao: 'HKC', name: 'Hong Kong Air Cargo', country: 'Hong Kong (SAR)', countryCode: 'HK', alliance: 'Independent', iataMember: true },
  { code: 'HX', prefix3: '851', icao: 'CRK', name: 'Hong Kong Airlines', country: 'Hong Kong (SAR)', countryCode: 'HK', alliance: 'Independent', iataMember: true },
  { code: 'UO', prefix3: '128', icao: 'HKE', name: 'Hong Kong Express Airways', country: 'Hong Kong (SAR)', countryCode: 'HK', alliance: 'Independent', iataMember: true },
  { code: 'W6', icao: 'WZZ', name: 'Wizz Air', country: 'Hungary', countryCode: 'HU', alliance: 'Independent', iataMember: false },
  { code: 'CC', prefix3: '318', icao: 'ABD', name: 'Air Atlanta Icelandic', country: 'Iceland', countryCode: 'IS', alliance: 'Independent', iataMember: true },
  { code: 'FI', prefix3: '108', icao: 'ICE', name: 'Icelandair', country: 'Iceland', countryCode: 'IS', alliance: 'Independent', iataMember: true },
  { code: 'IX', prefix3: '236', icao: 'AXB', name: 'Air India Express', country: 'India', countryCode: 'IN', alliance: 'Independent', iataMember: true },
  { code: 'QP', prefix3: '516', icao: 'AKJ', name: 'Akasa Air', country: 'India', countryCode: 'IN', alliance: 'Independent', iataMember: true },
  { code: 'SG', prefix3: '775', icao: 'SEJ', name: 'SpiceJet', country: 'India', countryCode: 'IN', alliance: 'Independent', iataMember: true },
  { code: 'UK', prefix3: '228', icao: 'VTI', name: 'Vistara / Air India Group', country: 'India', countryCode: 'IN', alliance: 'Star Alliance', iataMember: false },
  { code: '0B', prefix3: '245', icao: 'BBL', name: 'BBN Airlines Indonesia', country: 'Indonesia', countryCode: 'ID', alliance: 'Independent', iataMember: true },
  { code: 'ID', prefix3: '938', icao: 'BTK', name: 'Batik Air', country: 'Indonesia', countryCode: 'ID', alliance: 'Independent', iataMember: true },
  { code: 'QG', prefix3: '629', icao: 'CTV', name: 'Citilink', country: 'Indonesia', countryCode: 'ID', alliance: 'Independent', iataMember: true },
  { code: 'GA', prefix3: '126', icao: 'GIA', name: 'Garuda Indonesia', country: 'Indonesia', countryCode: 'ID', alliance: 'SkyTeam', iataMember: true },
  { code: 'JT', prefix3: '990', icao: 'LNI', name: 'Lion Air', country: 'Indonesia', countryCode: 'ID', alliance: 'Independent', iataMember: true },
  { code: 'IR', prefix3: '096', icao: 'IRA', name: 'Iran Air', country: 'Iran', countryCode: 'IR', alliance: 'Independent', iataMember: true },
  { code: 'B9', prefix3: '491', icao: 'IRB', name: 'Iran Airtour Airline', country: 'Iran', countryCode: 'IR', alliance: 'Independent', iataMember: true },
  { code: 'EP', prefix3: '815', icao: 'IRC', name: 'Iran Aseman Airlines', country: 'Iran', countryCode: 'IR', alliance: 'Independent', iataMember: true },
  { code: 'IF', prefix3: '017', icao: 'FBA', name: 'Fly Baghdad', country: 'Iraq', countryCode: 'IQ', alliance: 'Independent', iataMember: true },
  { code: '5H', prefix3: '914', icao: 'ABR', name: 'ASL Airlines Ireland', country: 'Ireland', countryCode: 'IE', alliance: 'Independent', iataMember: true },
  { code: 'EI', prefix3: '053', icao: 'EIN', name: 'Aer Lingus', country: 'Ireland', countryCode: 'IE', alliance: 'Independent', iataMember: true },
  { code: 'WX', prefix3: '689', icao: 'BCY', name: 'CityJet', country: 'Ireland', countryCode: 'IE', alliance: 'Independent', iataMember: true },
  { code: 'FR', icao: 'RYR', name: 'Ryanair', country: 'Ireland', countryCode: 'IE', alliance: 'Independent', iataMember: false },
  { code: 'IZ', prefix3: '238', icao: 'AIZ', name: 'Arkia Israeli Airlines', country: 'Israel', countryCode: 'IL', alliance: 'Independent', iataMember: true },
  { code: '5C', prefix3: '700', icao: 'ICL', name: 'Challenge Airlines (IL)', country: 'Israel', countryCode: 'IL', alliance: 'Independent', iataMember: true },
  { code: 'LY', prefix3: '114', icao: 'ELY', name: 'EL AL', country: 'Israel', countryCode: 'IL', alliance: 'Independent', iataMember: true },
  { code: '6H', prefix3: '818', icao: 'ISR', name: 'Israir', country: 'Israel', countryCode: 'IL', alliance: 'Independent', iataMember: true },
  { code: 'XZ', prefix3: '419', icao: 'AEZ', name: 'Aeroitalia', country: 'Italy', countryCode: 'IT', alliance: 'Independent', iataMember: true },
  { code: 'EN', prefix3: '101', icao: 'DLA', name: 'Air Dolomiti', country: 'Italy', countryCode: 'IT', alliance: 'Independent', iataMember: true },
  { code: 'AZ', prefix3: '055', icao: 'ITY', name: 'ITA Airways', country: 'Italy', countryCode: 'IT', alliance: 'SkyTeam', iataMember: true },
  { code: 'NO', prefix3: '703', icao: 'NOS', name: 'Neos', country: 'Italy', countryCode: 'IT', alliance: 'Independent', iataMember: true },
  { code: 'M4', prefix3: '408', icao: 'MSA', name: 'Poste Air Cargo', country: 'Italy', countryCode: 'IT', alliance: 'Independent', iataMember: true },
  { code: 'NU', prefix3: '353', icao: 'JTA', name: 'Japan Transocean Air', country: 'Japan', countryCode: 'JP', alliance: 'Independent', iataMember: true },
  { code: 'KZ', prefix3: '933', icao: 'NCA', name: 'Nippon Cargo Airlines', country: 'Japan', countryCode: 'JP', alliance: 'Independent', iataMember: true },
  { code: 'R5', prefix3: '151', icao: 'JAV', name: 'Jordan Aviation', country: 'Jordan', countryCode: 'JO', alliance: 'Independent', iataMember: true },
  { code: 'RJ', prefix3: '512', icao: 'RJA', name: 'Royal Jordanian', country: 'Jordan', countryCode: 'JO', alliance: 'oneworld', iataMember: true },
  { code: 'KC', prefix3: '465', icao: 'KZR', name: 'Air Astana', country: 'Kazakhstan', countryCode: 'KZ', alliance: 'Independent', iataMember: true },
  { code: 'FS', prefix3: '164', icao: 'AYN', name: 'FlyArystan', country: 'Kazakhstan', countryCode: 'KZ', alliance: 'Independent', iataMember: true },
  { code: 'IQ', icao: 'QAZ', name: 'Qazaq Air', country: 'Kazakhstan', countryCode: 'KZ', alliance: 'Independent', iataMember: true },
  { code: 'DV', prefix3: '655', icao: 'VSV', name: 'SCAT Airlines', country: 'Kazakhstan', countryCode: 'KZ', alliance: 'Independent', iataMember: true },
  { code: 'KQ', prefix3: '706', icao: 'KQA', name: 'Kenya Airways', country: 'Kenya', countryCode: 'KE', alliance: 'SkyTeam', iataMember: true },
  { code: 'J9', prefix3: '486', icao: 'JZR', name: 'Jazeera Airways', country: 'Kuwait', countryCode: 'KW', alliance: 'Independent', iataMember: true },
  { code: 'KU', prefix3: '229', icao: 'KAC', name: 'Kuwait Airways', country: 'Kuwait', countryCode: 'KW', alliance: 'Independent', iataMember: true },
  { code: 'QV', prefix3: '627', icao: 'LAO', name: 'Lao Airlines', country: 'Laos', countryCode: 'LA', alliance: 'Independent', iataMember: true },
  { code: 'BT', prefix3: '657', icao: 'BTI', name: 'Air Baltic', country: 'Latvia', countryCode: 'LV', alliance: 'Independent', iataMember: true },
  { code: 'ME', prefix3: '076', icao: 'MEA', name: 'MEA', country: 'Lebanon', countryCode: 'LB', alliance: 'SkyTeam', iataMember: true },
  { code: 'X9', icao: 'NVD', name: 'Avion Express', country: 'Lithuania', countryCode: 'LT', alliance: 'Independent', iataMember: true },
  { code: 'R6*', icao: 'DNU', name: 'DAT (LT)', country: 'Lithuania', countryCode: 'LT', alliance: 'Independent', iataMember: true },
  { code: 'GW*', prefix3: '059', icao: 'GJT', name: 'GetJet Airlines', country: 'Lithuania', countryCode: 'LT', alliance: 'Independent', iataMember: true },
  { code: 'HN*', icao: 'HST', name: 'Heston Airlines', country: 'Lithuania', countryCode: 'LT', alliance: 'Independent', iataMember: true },
  { code: 'KJ*', icao: 'KLJ', name: 'KlasJet', country: 'Lithuania', countryCode: 'LT', alliance: 'Independent', iataMember: true },
  { code: 'CV', prefix3: '172', icao: 'CLX', name: 'Cargolux', country: 'Luxembourg', countryCode: 'LU', alliance: 'Independent', iataMember: true },
  { code: 'LG', prefix3: '149', icao: 'LGL', name: 'Luxair', country: 'Luxembourg', countryCode: 'LU', alliance: 'Independent', iataMember: true },
  { code: 'NX', prefix3: '675', icao: 'AMU', name: 'Air Macau', country: 'Macao (SAR)', countryCode: 'MO', alliance: 'Independent', iataMember: true },
  { code: 'MD', prefix3: '258', icao: 'MGY', name: 'Madagascar Airlines', country: 'Madagascar', countryCode: 'MG', alliance: 'Independent', iataMember: true },
  { code: 'AK', prefix3: '807', icao: 'AXM', name: 'AirAsia', country: 'Malaysia', countryCode: 'MY', alliance: 'Independent', iataMember: false },
  { code: 'OD', prefix3: '816', icao: 'MXD', name: 'Batik Air Malaysia', country: 'Malaysia', countryCode: 'MY', alliance: 'Independent', iataMember: true },
  { code: 'RE', prefix3: '521', icao: 'GJM', name: 'Airhub Airlines', country: 'Malta', countryCode: 'MT', alliance: 'Independent', iataMember: true },
  { code: '4X', icao: 'MLH', name: 'Avion Express Malta', country: 'Malta', countryCode: 'MT', alliance: 'Independent', iataMember: true },
  { code: '3L*', icao: 'HFM', name: 'Hi Fly (Malta)', country: 'Malta', countryCode: 'MT', alliance: 'Independent', iataMember: true },
  { code: 'KM', prefix3: '643', icao: 'KMM', name: 'KM Malta Airlines', country: 'Malta', countryCode: 'MT', alliance: 'Independent', iataMember: true },
  { code: 'LYX', icao: 'LYX', name: 'SmartLynx Airlines Malta', country: 'Malta', countryCode: 'MT', alliance: 'Independent', iataMember: true },
  { code: 'VO', prefix3: '676', icao: 'UVL', name: 'Universal Air', country: 'Malta', countryCode: 'MT', alliance: 'Independent', iataMember: true },
  { code: 'L6', prefix3: '495', icao: 'MAI', name: 'Mauritania Airlines International', country: 'Mauritania', countryCode: 'MR', alliance: 'Independent', iataMember: true },
  { code: 'MK', prefix3: '239', icao: 'MAU', name: 'Air Mauritius', country: 'Mauritius', countryCode: 'MU', alliance: 'Independent', iataMember: true },
  { code: 'AM', prefix3: '139', icao: 'AMX', name: 'Aeromexico', country: 'Mexico', countryCode: 'MX', alliance: 'SkyTeam', iataMember: true },
  { code: 'E7', prefix3: '355', icao: 'ESF', name: 'Estafeta Cargo', country: 'Mexico', countryCode: 'MX', alliance: 'Independent', iataMember: true },
  { code: 'M7', prefix3: '865', icao: 'MAA', name: 'MasAir', country: 'Mexico', countryCode: 'MX', alliance: 'Independent', iataMember: true },
  { code: 'Y4', prefix3: '036', icao: 'VOI', name: 'Volaris', country: 'Mexico', countryCode: 'MX', alliance: 'Independent', iataMember: true },
  { code: '5F', prefix3: '130', icao: 'FIA', name: 'FLYONE', country: 'Moldova', countryCode: 'MD', alliance: 'Independent', iataMember: true },
  { code: 'M0', prefix3: '970', icao: 'MNG', name: 'Aero Mongolia', country: 'Mongolia', countryCode: 'MN', alliance: 'Independent', iataMember: true },
  { code: 'OM', prefix3: '289', icao: 'MGL', name: 'MIAT Mongolian Airlines', country: 'Mongolia', countryCode: 'MN', alliance: 'Independent', iataMember: true },
  { code: '4O', prefix3: '400', icao: 'MNE', name: 'Air Montenegro', country: 'Montenegro', countryCode: 'ME', alliance: 'Independent', iataMember: true },
  { code: 'AT', prefix3: '147', icao: 'RAM', name: 'Royal Air Maroc', country: 'Morocco', countryCode: 'MA', alliance: 'oneworld', iataMember: true },
  { code: 'TM', prefix3: '068', icao: 'LAM', name: 'LAM', country: 'Mozambique', countryCode: 'MZ', alliance: 'Independent', iataMember: true },
  { code: '8M', prefix3: '599', icao: 'MMA', name: 'Myanmar Airways International', country: 'Myanmar', countryCode: 'MM', alliance: 'Independent', iataMember: true },
  { code: 'UB', prefix3: '665', icao: 'UBA', name: 'Myanmar National Airlines', country: 'Myanmar', countryCode: 'MM', alliance: 'Independent', iataMember: true },
  { code: 'WV', icao: 'FLN', name: 'Fly Namibia', country: 'Namibia', countryCode: 'NA', alliance: 'Independent', iataMember: true },
  { code: 'H9', prefix3: '769', icao: 'HIM', name: 'Himalaya Airlines', country: 'Nepal', countryCode: 'NP', alliance: 'Independent', iataMember: true },
  { code: 'MP', prefix3: '129', icao: 'MPH', name: 'Martinair Cargo', country: 'Netherlands', countryCode: 'NL', alliance: 'Independent', iataMember: true },
  { code: 'TY', prefix3: '190', icao: 'TPC', name: 'Air Caledonie', country: 'New Caledonia', countryCode: 'NC', alliance: 'Independent', iataMember: true },
  { code: 'SB', prefix3: '063', icao: 'ACI', name: 'Aircalin', country: 'New Caledonia', countryCode: 'NC', alliance: 'Independent', iataMember: true },
  { code: 'NZ', prefix3: '086', icao: 'ANZ', name: 'Air New Zealand', country: 'New Zealand', countryCode: 'NZ', alliance: 'Star Alliance', iataMember: true },
  { code: 'P4', prefix3: '710', icao: 'APK', name: 'Air Peace', country: 'Nigeria', countryCode: 'NG', alliance: 'Independent', iataMember: true },
  { code: 'QI', prefix3: '704', icao: 'IAN', name: 'Ibom Air', country: 'Nigeria', countryCode: 'NG', alliance: 'Independent', iataMember: true },
  { code: 'OF', prefix3: '559', icao: 'OLA', name: 'Overland Airways', country: 'Nigeria', countryCode: 'NG', alliance: 'Independent', iataMember: true },
  { code: 'UN', icao: 'NUA', name: 'United Nigeria Airlines', country: 'Nigeria', countryCode: 'NG', alliance: 'Independent', iataMember: true },
  { code: 'VK', prefix3: '688', icao: 'FVJ', name: 'ValueJet', country: 'Nigeria', countryCode: 'NG', alliance: 'Independent', iataMember: true },
  { code: 'JS', prefix3: '120', icao: 'KOR', name: 'Air Koryo', country: 'North Korea', countryCode: 'KP', alliance: 'Independent', iataMember: true },
  { code: 'WF', prefix3: '701', icao: 'WIF', name: 'Wideroe', country: 'Norway', countryCode: 'NO', alliance: 'Independent', iataMember: true },
  { code: 'WY', prefix3: '910', icao: 'OMA', name: 'Oman Air', country: 'Oman', countryCode: 'OM', alliance: 'oneworld', iataMember: true },
  { code: 'OV', prefix3: '960', icao: 'OMS', name: 'Salam Air', country: 'Oman', countryCode: 'OM', alliance: 'Independent', iataMember: true },
  { code: 'PK', prefix3: '214', icao: 'PIA', name: 'Pakistan International Airlines', country: 'Pakistan', countryCode: 'PK', alliance: 'Independent', iataMember: true },
  { code: 'PA', icao: 'ABQ', name: 'airblue', country: 'Pakistan', countryCode: 'PK', alliance: 'Independent', iataMember: false },
  { code: 'CM', prefix3: '230', icao: 'CMP', name: 'COPA Airlines', country: 'Panama', countryCode: 'PA', alliance: 'Star Alliance', iataMember: true },
  { code: 'PX', prefix3: '656', icao: 'ANG', name: 'Air Niugini', country: 'Papua New Guinea', countryCode: 'PG', alliance: 'Independent', iataMember: true },
  { code: 'PZ', prefix3: '692', icao: 'LAP', name: 'LATAM Airlines Paraguay', country: 'Paraguay', countryCode: 'PY', alliance: 'Independent', iataMember: true },
  { code: 'ZP', prefix3: '445', icao: 'AZP', name: 'Paranair', country: 'Paraguay', countryCode: 'PY', alliance: 'Independent', iataMember: true },
  { code: 'JZ', prefix3: '981', icao: 'JAP', name: 'JetSMART Peru', country: 'Peru', countryCode: 'PE', alliance: 'Independent', iataMember: true },
  { code: 'LP', prefix3: '544', icao: 'LPE', name: 'LATAM Airlines Peru', country: 'Peru', countryCode: 'PE', alliance: 'Independent', iataMember: true },
  { code: '5J', prefix3: '203', icao: 'CEB', name: 'Cebu Pacific', country: 'Philippines', countryCode: 'PH', alliance: 'Independent', iataMember: true },
  { code: '2P', prefix3: '211', icao: 'GAP', name: 'PAL Express', country: 'Philippines', countryCode: 'PH', alliance: 'Independent', iataMember: true },
  { code: 'PR', prefix3: '079', icao: 'PAL', name: 'Philippine Airlines', country: 'Philippines', countryCode: 'PH', alliance: 'Independent', iataMember: true },
  { code: 'LO', prefix3: '080', icao: 'LOT', name: 'LOT Polish Airlines', country: 'Poland', countryCode: 'PL', alliance: 'Star Alliance', iataMember: true },
  { code: 'S4', prefix3: '331', icao: 'RZO', name: 'Azores Airlines', country: 'Portugal', countryCode: 'PT', alliance: 'Independent', iataMember: true },
  { code: 'YU', prefix3: '551', icao: 'MMZ', name: 'EuroAtlantic Airways', country: 'Portugal', countryCode: 'PT', alliance: 'Independent', iataMember: true },
  { code: '5K*', icao: 'HFY', name: 'Hi Fly', country: 'Portugal', countryCode: 'PT', alliance: 'Independent', iataMember: true },
  { code: '6O', prefix3: '182', icao: 'OBS', name: 'Iberojet', country: 'Portugal', countryCode: 'PT', alliance: 'Independent', iataMember: true },
  { code: 'NI*', icao: 'PGA', name: 'PGA-Portugalia Airlines', country: 'Portugal', countryCode: 'PT', alliance: 'Independent', iataMember: true },
  { code: 'SP', prefix3: '737', icao: 'SAT', name: 'SATA Air Acores', country: 'Portugal', countryCode: 'PT', alliance: 'Independent', iataMember: true },
  { code: 'TP', prefix3: '047', icao: 'TAP', name: 'TAP Air Portugal', country: 'Portugal', countryCode: 'PT', alliance: 'Star Alliance', iataMember: true },
  { code: 'WI', prefix3: '097', icao: 'WHT', name: 'White coloured by you', country: 'Portugal', countryCode: 'PT', alliance: 'Independent', iataMember: true },
  { code: 'V3', prefix3: '021', icao: 'KRP', name: 'Carpatair', country: 'Romania', countryCode: 'RO', alliance: 'Independent', iataMember: true },
  { code: 'DN', icao: 'DNA', name: 'DAN AIR', country: 'Romania', countryCode: 'RO', alliance: 'Independent', iataMember: true },
  { code: 'H3', icao: 'HLJ', name: 'Hello Jets', country: 'Romania', countryCode: 'RO', alliance: 'Independent', iataMember: true },
  { code: 'RO', prefix3: '281', icao: 'ROT', name: 'TAROM', country: 'Romania', countryCode: 'RO', alliance: 'SkyTeam', iataMember: true },
  { code: 'SU', prefix3: '555', icao: 'AFL', name: 'Aeroflot', country: 'Russia', countryCode: 'RU', alliance: 'Independent', iataMember: true },
  { code: 'EO', prefix3: '770', icao: 'KAR', name: 'Ikar', country: 'Russia', countryCode: 'RU', alliance: 'Independent', iataMember: true },
  { code: 'Y7', prefix3: '476', icao: 'TYA', name: 'NordStar', country: 'Russia', countryCode: 'RU', alliance: 'Independent', iataMember: true },
  { code: 'N4', prefix3: '216', icao: 'NWS', name: 'Nordwind Airlines', country: 'Russia', countryCode: 'RU', alliance: 'Independent', iataMember: true },
  { code: 'FV', prefix3: '195', icao: 'SDM', name: 'Rossiya Airlines', country: 'Russia', countryCode: 'RU', alliance: 'Independent', iataMember: true },
  { code: '7R', prefix3: '362', icao: 'RLU', name: 'RusLine', country: 'Russia', countryCode: 'RU', alliance: 'Independent', iataMember: true },
  { code: 'S7', prefix3: '421', icao: 'SBI', name: 'S7 Airlines', country: 'Russia', countryCode: 'RU', alliance: 'Independent', iataMember: true },
  { code: '5N', prefix3: '316', icao: 'AUL', name: 'Smartavia', country: 'Russia', countryCode: 'RU', alliance: 'Independent', iataMember: true },
  { code: 'UT', prefix3: '298', icao: 'UTA', name: 'UTair', country: 'Russia', countryCode: 'RU', alliance: 'Independent', iataMember: true },
  { code: 'U6', prefix3: '262', icao: 'SVR', name: 'Ural Airlines', country: 'Russia', countryCode: 'RU', alliance: 'Independent', iataMember: true },
  { code: 'WB', prefix3: '459', icao: 'RWD', name: 'RwandAir', country: 'Rwanda', countryCode: 'RW', alliance: 'Independent', iataMember: true },
  { code: 'XY', prefix3: '593', icao: 'KNE', name: 'Flynas', country: 'Saudi Arabia', countryCode: 'SA', alliance: 'Independent', iataMember: true },
  { code: 'RX', prefix3: '122', icao: 'RXI', name: 'Riyadh Air', country: 'Saudi Arabia', countryCode: 'SA', alliance: 'Independent', iataMember: true },
  { code: 'F3', prefix3: '560', icao: 'FAD', name: 'flyadeal', country: 'Saudi Arabia', countryCode: 'SA', alliance: 'Independent', iataMember: true },
  { code: 'HC', prefix3: '490', icao: 'SZN', name: 'Air Senegal', country: 'Senegal', countryCode: 'SN', alliance: 'Independent', iataMember: true },
  { code: 'JU', prefix3: '115', icao: 'ASL', name: 'Air Serbia', country: 'Serbia', countryCode: 'RS', alliance: 'Independent', iataMember: true },
  { code: 'HM', prefix3: '061', icao: 'SEY', name: 'Air Seychelles', country: 'Seychelles', countryCode: 'SC', alliance: 'Independent', iataMember: true },
  { code: 'TR', prefix3: '668', icao: 'TGW', name: 'Scoot', country: 'Singapore', countryCode: 'SG', alliance: 'Independent', iataMember: true },
  { code: 'WM', prefix3: '295', icao: 'WIA', name: 'Winair', country: 'Sint Maarten', countryCode: 'SX', alliance: 'Independent', iataMember: true },
  { code: 'IE', prefix3: '193', icao: 'SOL', name: 'Solomon Airlines', country: 'Solomon Islands', countryCode: 'SB', alliance: 'Independent', iataMember: true },
  { code: '4Z', prefix3: '749', icao: 'LNK', name: 'Airlink', country: 'South Africa', countryCode: 'ZA', alliance: 'Independent', iataMember: true },
  { code: '5Z', prefix3: '225', icao: 'KEM', name: 'CemAir', country: 'South Africa', countryCode: 'ZA', alliance: 'Independent', iataMember: true },
  { code: 'GE', prefix3: '698', icao: 'GBB', name: 'Global Airways and Lift', country: 'South Africa', countryCode: 'ZA', alliance: 'Independent', iataMember: true },
  { code: 'FA', prefix3: '640', icao: 'SFR', name: 'Safair', country: 'South Africa', countryCode: 'ZA', alliance: 'Independent', iataMember: true },
  { code: 'SA', prefix3: '083', icao: 'SAA', name: 'South African Airways', country: 'South Africa', countryCode: 'ZA', alliance: 'Star Alliance', iataMember: true },
  { code: 'KJ', prefix3: '994', icao: 'AIH', name: 'AIRZETA', country: 'South Korea', countryCode: 'KR', alliance: 'Independent', iataMember: true },
  { code: 'YP', prefix3: '350', icao: 'APZ', name: 'Air Premia', country: 'South Korea', countryCode: 'KR', alliance: 'Independent', iataMember: true },
  { code: 'OZ', prefix3: '988', icao: 'AAR', name: 'Asiana Airlines', country: 'South Korea', countryCode: 'KR', alliance: 'Star Alliance', iataMember: true },
  { code: 'ZE', prefix3: '839', icao: 'ESR', name: 'Eastar Jet', country: 'South Korea', countryCode: 'KR', alliance: 'Independent', iataMember: true },
  { code: '7C', prefix3: '806', icao: 'JJA', name: 'Jeju Air', country: 'South Korea', countryCode: 'KR', alliance: 'Independent', iataMember: true },
  { code: 'LJ', prefix3: '718', icao: 'JNA', name: 'Jin Air', country: 'South Korea', countryCode: 'KR', alliance: 'Independent', iataMember: true },
  { code: 'TW', prefix3: '722', icao: 'TWB', name: 'Trinity Airways', country: 'South Korea', countryCode: 'KR', alliance: 'Independent', iataMember: true },
  { code: 'UX', prefix3: '996', icao: 'AEA', name: 'Air Europa', country: 'Spain', countryCode: 'ES', alliance: 'SkyTeam', iataMember: true },
  { code: 'YW', prefix3: '694', icao: 'ANE', name: 'Air Nostrum', country: 'Spain', countryCode: 'ES', alliance: 'Independent', iataMember: true },
  { code: 'LAV', icao: 'LAV', name: 'Albastar', country: 'Spain', countryCode: 'ES', alliance: 'Independent', iataMember: true },
  { code: 'NT', prefix3: '474', icao: 'IBB', name: 'Binter Canarias', country: 'Spain', countryCode: 'ES', alliance: 'Independent', iataMember: true },
  { code: 'IB', prefix3: '075', icao: 'IBE', name: 'IBERIA', country: 'Spain', countryCode: 'ES', alliance: 'oneworld', iataMember: true },
  { code: 'E9', prefix3: '783', icao: 'EVE', name: 'Iberojet Airlines', country: 'Spain', countryCode: 'ES', alliance: 'Independent', iataMember: true },
  { code: 'LL', prefix3: '005', icao: 'LVL', name: 'LEVEL', country: 'Spain', countryCode: 'ES', alliance: 'Independent', iataMember: true },
  { code: 'PUE', icao: 'PUE', name: 'Plus Ultra', country: 'Spain', countryCode: 'ES', alliance: 'Independent', iataMember: true },
  { code: 'P6', prefix3: '433', icao: 'PVG', name: 'Privilege Style', country: 'Spain', countryCode: 'ES', alliance: 'Independent', iataMember: true },
  { code: 'WT', prefix3: '221', icao: 'SWT', name: 'Swiftair', country: 'Spain', countryCode: 'ES', alliance: 'Independent', iataMember: true },
  { code: 'V7', prefix3: '712', icao: 'VOE', name: 'Volotea', country: 'Spain', countryCode: 'ES', alliance: 'Independent', iataMember: true },
  { code: 'VY', prefix3: '030', icao: 'VLG', name: 'Vueling', country: 'Spain', countryCode: 'ES', alliance: 'Independent', iataMember: true },
  { code: 'EB', prefix3: '460', icao: 'PLM', name: 'Wamos Air', country: 'Spain', countryCode: 'ES', alliance: 'Independent', iataMember: true },
  { code: '2W', prefix3: '825', icao: 'WFL', name: 'World2Fly', country: 'Spain', countryCode: 'ES', alliance: 'Independent', iataMember: true },
  { code: 'J4', prefix3: '367', icao: 'BDR', name: 'Badr Airlines', country: 'Sudan', countryCode: 'SD', alliance: 'Independent', iataMember: true },
  { code: 'TF*', prefix3: '276', icao: 'BRX', name: 'Braathens Regional Airways', country: 'Sweden', countryCode: 'SE', alliance: 'Independent', iataMember: true },
  { code: 'HP', prefix3: '415', icao: 'APF', name: 'PopulAir', country: 'Sweden', countryCode: 'SE', alliance: 'Independent', iataMember: true },
  { code: 'SK', prefix3: '117', icao: 'SAS', name: 'SAS', country: 'Sweden', countryCode: 'SE', alliance: 'SkyTeam', iataMember: true },
  { code: 'CS', prefix3: '581', icao: 'CSW', name: 'Chair Airlines', country: 'Switzerland', countryCode: 'CH', alliance: 'Independent', iataMember: true },
  { code: 'WK', prefix3: '945', icao: 'EDW', name: 'Edelweiss Air', country: 'Switzerland', countryCode: 'CH', alliance: 'Independent', iataMember: true },
  { code: 'LX', prefix3: '724', icao: 'SWR', name: 'SWISS', country: 'Switzerland', countryCode: 'CH', alliance: 'Star Alliance', iataMember: true },
  { code: 'RB', prefix3: '070', icao: 'SYR', name: 'Syrianair', country: 'Syria', countryCode: 'SY', alliance: 'Independent', iataMember: true },
  { code: 'SZ', prefix3: '413', icao: 'SMR', name: 'Somon Air', country: 'Tajikistan', countryCode: 'TJ', alliance: 'Independent', iataMember: true },
  { code: 'TC', prefix3: '197', icao: 'ATC', name: 'Air Tanzania', country: 'Tanzania', countryCode: 'TZ', alliance: 'Independent', iataMember: true },
  { code: 'PW', prefix3: '031', icao: 'PRF', name: 'Precision Air', country: 'Tanzania', countryCode: 'TZ', alliance: 'Independent', iataMember: true },
  { code: 'PG', prefix3: '829', icao: 'BKP', name: 'Bangkok Airways', country: 'Thailand', countryCode: 'TH', alliance: 'Independent', iataMember: true },
  { code: 'DD', prefix3: '596', icao: 'NOK', name: 'Nok Air', country: 'Thailand', countryCode: 'TH', alliance: 'Independent', iataMember: true },
  { code: 'FD', prefix3: '843', icao: 'AIQ', name: 'Thai AirAsia', country: 'Thailand', countryCode: 'TH', alliance: 'Independent', iataMember: false },
  { code: 'SL', prefix3: '310', icao: 'TLM', name: 'Thai Lion Air', country: 'Thailand', countryCode: 'TH', alliance: 'Independent', iataMember: true },
  { code: 'KP', prefix3: '032', icao: 'SKK', name: 'ASKY', country: 'Togo', countryCode: 'TG', alliance: 'Independent', iataMember: true },
  { code: 'BW', prefix3: '106', icao: 'BWA', name: 'Caribbean Airlines', country: 'Trinidad and Tobago', countryCode: 'TT', alliance: 'Independent', iataMember: true },
  { code: 'BJ', prefix3: '796', icao: 'LBT', name: 'Nouvelair', country: 'Tunisia', countryCode: 'TN', alliance: 'Independent', iataMember: true },
  { code: 'TU', prefix3: '199', icao: 'TAR', name: 'Tunisair', country: 'Tunisia', countryCode: 'TN', alliance: 'Independent', iataMember: true },
  { code: 'VF', prefix3: '204', icao: 'TKJ', name: 'AJet', country: 'Türkiye', countryCode: 'TR', alliance: 'Independent', iataMember: true },
  { code: 'B5', prefix3: '386', icao: 'BBT', name: 'BBN Airlines', country: 'Türkiye', countryCode: 'TR', alliance: 'Independent', iataMember: true },
  { code: 'XC', prefix3: '395', icao: 'CAI', name: 'Corendon Airlines', country: 'Türkiye', countryCode: 'TR', alliance: 'Independent', iataMember: true },
  { code: 'FH', icao: 'FHY', name: 'Freebird Airlines', country: 'Türkiye', countryCode: 'TR', alliance: 'Independent', iataMember: true },
  { code: 'MB', prefix3: '716', icao: 'MNB', name: 'MNG Airlines', country: 'Türkiye', countryCode: 'TR', alliance: 'Independent', iataMember: true },
  { code: '4M', prefix3: '734', icao: 'MGH', name: 'Mavi Gök Airlines (MGA)', country: 'Türkiye', countryCode: 'TR', alliance: 'Independent', iataMember: true },
  { code: 'PC', prefix3: '624', icao: 'PGT', name: 'Pegasus Airlines', country: 'Türkiye', countryCode: 'TR', alliance: 'Independent', iataMember: true },
  { code: '2S', prefix3: '263', icao: 'STW', name: 'Southwind Airlines', country: 'Türkiye', countryCode: 'TR', alliance: 'Independent', iataMember: true },
  { code: 'XQ', prefix3: '564', icao: 'SXS', name: 'SunExpress', country: 'Türkiye', countryCode: 'TR', alliance: 'Independent', iataMember: true },
  { code: 'TI*', prefix3: '768', icao: 'TWI', name: 'Tailwind Airlines', country: 'Türkiye', countryCode: 'TR', alliance: 'Independent', iataMember: true },
  { code: 'GO*', prefix3: '444', icao: 'KZU', name: 'ULS Airlines Cargo', country: 'Türkiye', countryCode: 'TR', alliance: 'Independent', iataMember: true },
  { code: 'PQ', prefix3: '010', icao: 'SQP', name: 'SkyUp Airlines', country: 'Ukraine', countryCode: 'UA', alliance: 'Independent', iataMember: true },
  { code: 'G9', prefix3: '514', icao: 'ABY', name: 'Air Arabia', country: 'United Arab Emirates', countryCode: 'AE', alliance: 'Independent', iataMember: true },
  { code: '3L', icao: 'ADY', name: 'Air Arabia Abu Dhabi', country: 'United Arab Emirates', countryCode: 'AE', alliance: 'Independent', iataMember: false },
  { code: 'FZ', prefix3: '141', icao: 'FDB', name: 'flydubai', country: 'United Arab Emirates', countryCode: 'AE', alliance: 'Independent', iataMember: true },
  { code: 'D0', prefix3: '936', icao: 'DHK', name: 'DHL Air', country: 'United Kingdom', countryCode: 'GB', alliance: 'Independent', iataMember: true },
  { code: 'LM', prefix3: '682', icao: 'LOG', name: 'Loganair', country: 'United Kingdom', countryCode: 'GB', alliance: 'Independent', iataMember: true },
  { code: 'VS', prefix3: '932', icao: 'VIR', name: 'Virgin Atlantic', country: 'United Kingdom', countryCode: 'GB', alliance: 'SkyTeam', iataMember: true },
  { code: 'U2', icao: 'EZY', name: 'easyJet', country: 'United Kingdom', countryCode: 'GB', alliance: 'Independent', iataMember: false },
  { code: 'GB', prefix3: '832', icao: 'ABX', name: 'ABX Air', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: 'AS', prefix3: '027', icao: 'ASA', name: 'Alaska Airlines', country: 'United States', countryCode: 'US', alliance: 'oneworld', iataMember: true },
  { code: 'G4', prefix3: '268', icao: 'AAY', name: 'Allegiant', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: '5Y', prefix3: '369', icao: 'GTI', name: 'Atlas Air', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: '2D*', icao: '2D', name: 'Eastern Airlines', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: 'FX', prefix3: '023', icao: 'FDX', name: 'FedEx Express', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: 'F9', prefix3: '422', icao: 'FFT', name: 'Frontier Airlines', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: 'G6', prefix3: '402', icao: 'GXA', name: 'GlobalX', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: 'HA', prefix3: '173', icao: 'HAL', name: 'Hawaiian Airlines', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: 'B6', prefix3: '279', icao: 'JBU', name: 'JetBlue', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: 'N8', prefix3: '416', icao: 'NCR', name: 'National Airlines', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: 'PO', prefix3: '403', icao: 'PAC', name: 'Polar Air Cargo', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: 'WN', prefix3: '526', icao: 'SWA', name: 'Southwest Airlines', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: 'SY', prefix3: '337', icao: 'SCX', name: 'Sun Country Airlines', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: '5X', prefix3: '406', icao: 'UPS', name: 'UPS Airlines', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: 'HY', prefix3: '250', icao: 'UZB', name: 'Uzbekistan Airways', country: 'Uzbekistan', countryCode: 'UZ', alliance: 'Independent', iataMember: true },
  { code: 'NF', prefix3: '264', icao: 'AVN', name: 'Air Vanuatu', country: 'Vanuatu', countryCode: 'VU', alliance: 'Independent', iataMember: true },
  { code: 'QH', prefix3: '926', icao: 'BAV', name: 'Bamboo Airways', country: 'Viet Nam', countryCode: 'VN', alliance: 'Independent', iataMember: true },
  { code: 'VJ', prefix3: '978', icao: 'VJC', name: 'Vietjet', country: 'Viet Nam', countryCode: 'VN', alliance: 'Independent', iataMember: true },
  { code: 'VN', prefix3: '738', icao: 'HVN', name: 'Vietnam Airlines', country: 'Viet Nam', countryCode: 'VN', alliance: 'SkyTeam', iataMember: true },
  { code: 'P0', prefix3: '659', icao: 'PFZ', name: 'Proflight Zambia', country: 'Zambia', countryCode: 'ZM', alliance: 'Independent', iataMember: true },
  { code: 'FN', prefix3: '334', icao: 'FJW', name: 'Fastjet Zimbabwe', country: 'Zimbabwe', countryCode: 'ZW', alliance: 'Independent', iataMember: true },
  { code: 'HV', prefix3: '979', icao: 'TRA', name: 'Transavia', country: 'Netherlands', countryCode: 'NL', alliance: 'Independent', iataMember: true },
  { code: 'TO', prefix3: '978', icao: 'TVF', name: 'Transavia France', country: 'France', countryCode: 'FR', alliance: 'Independent', iataMember: true },
  { code: 'LS', prefix3: '930', icao: 'EXS', name: 'Jet2.com', country: 'United Kingdom', countryCode: 'GB', alliance: 'Independent', iataMember: true },
  { code: 'DY', prefix3: '328', icao: 'NOZ', name: 'Norwegian Air Shuttle', country: 'Norway', countryCode: 'NO', alliance: 'Independent', iataMember: true },
  { code: 'ZB', prefix3: '747', icao: 'ABN', name: 'Air Albania', country: 'Albania', countryCode: 'AL', alliance: 'Independent', iataMember: true },
  { code: '6A', prefix3: '942', icao: 'AMW', name: 'Armenia Airways', country: 'Armenia', countryCode: 'AM', alliance: 'Independent', iataMember: true },
  { code: 'Q2', prefix3: '811', icao: 'DQA', name: 'Maldivian', country: 'Maldives', countryCode: 'MV', alliance: 'Independent', iataMember: true },
  { code: 'UR', prefix3: '673', icao: 'UGD', name: 'Uganda Airlines', country: 'Uganda', countryCode: 'UG', alliance: 'Independent', iataMember: true },
  { code: 'HF', prefix3: '310', icao: 'VRE', name: 'Air Côte d\'Ivoire', country: 'Côte d\'Ivoire', countryCode: 'CI', alliance: 'Independent', iataMember: true },
  { code: 'NK', prefix3: '487', icao: 'NKS', name: 'Spirit Airlines', country: 'United States', countryCode: 'US', alliance: 'Independent', iataMember: true },
  { code: 'VB', prefix3: '962', icao: 'VIV', name: 'Viva Aerobus', country: 'Mexico', countryCode: 'MX', alliance: 'Independent', iataMember: true },
  { code: 'JQ', prefix3: '041', icao: 'JST', name: 'Jetstar Airways', country: 'Australia', countryCode: 'AU', alliance: 'Independent', iataMember: true },
  { code: 'RA', prefix3: '285', icao: 'RNA', name: 'Nepal Airlines', country: 'Nepal', countryCode: 'NP', alliance: 'Independent', iataMember: true },
  { code: 'ER', prefix3: '991', icao: 'SEP', name: 'SereneAir', country: 'Pakistan', countryCode: 'PK', alliance: 'Independent', iataMember: false },
  { code: 'IA', prefix3: '073', icao: 'IAW', name: 'Iraqi Airways', country: 'Iraq', countryCode: 'IQ', alliance: 'Independent', iataMember: true },
  { code: '3K', prefix3: '126', icao: 'JSA', name: 'Jetstar Asia', country: 'Singapore', countryCode: 'SG', alliance: 'Independent', iataMember: true },
  { code: 'Z2', prefix3: '856', icao: 'EZD', name: 'Philippines AirAsia', country: 'Philippines', countryCode: 'PH', alliance: 'Independent', iataMember: false },
  { code: 'MM', prefix3: '266', icao: 'APJ', name: 'Peach Aviation', country: 'Japan', countryCode: 'JP', alliance: 'Independent', iataMember: false },
  { code: 'PS', prefix3: '566', icao: 'AUI', name: 'Ukraine International Airlines', country: 'Ukraine', countryCode: 'UA', alliance: 'Independent', iataMember: true },
];

// Global Airport Directory covering 100% of IATA Member Countries & Territories
export const IATA_AIRPORTS: IataAirportEntry[] = [
  { code: 'DAC', name: 'Hazrat Shahjalal International Airport', city: 'Dhaka', country: 'Bangladesh', countryCode: 'BD', region: 'Bangladesh', airlines: ['BG', 'BS', 'VQ', '2A', 'EK', 'QR', 'SQ', 'TK', 'EY', 'SV', 'GF', 'KU', 'J9', 'WY', 'OV', 'FZ', 'G9', 'MH', 'OD', 'AK', 'TG', 'UL', 'AI', '6E', 'CZ', 'MU', 'ET', 'MS', 'KB', 'H9'] },
  { code: 'CGP', name: 'Shah Amanat International Airport', city: 'Chattogram', country: 'Bangladesh', countryCode: 'BD', region: 'Bangladesh', airlines: ['BG', 'BS', 'VQ', '2A', 'FZ', 'G9', 'WY', 'OV', 'J9'] },
  { code: 'CXB', name: 'Cox\'s Bazar Airport', city: 'Cox\'s Bazar', country: 'Bangladesh', countryCode: 'BD', region: 'Bangladesh', airlines: ['BG', 'BS', 'VQ', '2A'] },
  { code: 'ZYL', name: 'Osmani International Airport', city: 'Sylhet', country: 'Bangladesh', countryCode: 'BD', region: 'Bangladesh', airlines: ['BG', 'BS', 'VQ', '2A', 'FZ'] },
  { code: 'JSR', name: 'Jashore Airport', city: 'Jashore', country: 'Bangladesh', countryCode: 'BD', region: 'Bangladesh', airlines: ['BG', 'BS', 'VQ', '2A'] },
  { code: 'RJH', name: 'Shah Makhdum Airport', city: 'Rajshahi', country: 'Bangladesh', countryCode: 'BD', region: 'Bangladesh', airlines: ['BG', 'BS', 'VQ', '2A'] },
  { code: 'SPD', name: 'Saidpur Airport', city: 'Saidpur', country: 'Bangladesh', countryCode: 'BD', region: 'Bangladesh', airlines: ['BG', 'BS', 'VQ', '2A'] },
  { code: 'BZL', name: 'Barishal Airport', city: 'Barishal', country: 'Bangladesh', countryCode: 'BD', region: 'Bangladesh', airlines: ['BG', 'BS', 'VQ', '2A'] },
  { code: 'DXB', name: 'Dubai International Airport', city: 'Dubai', country: 'United Arab Emirates', countryCode: 'AE', region: 'Middle East', airlines: ['EK', 'EY', 'G9', '3L', 'FZ', 'BG', 'BS', 'BA', 'LH', 'SQ', 'QR', 'SV', 'AI', '6E', 'TK', 'AF', 'KL', 'QF', 'AC', 'UA'] },
  { code: 'AUH', name: 'Zayed International Airport', city: 'Abu Dhabi', country: 'United Arab Emirates', countryCode: 'AE', region: 'Middle East', airlines: ['EK', 'EY', 'G9', '3L', 'FZ', 'BG', 'BS', 'W6', 'AI', '6E', 'BA', 'LH'] },
  { code: 'SHJ', name: 'Sharjah International Airport', city: 'Sharjah', country: 'United Arab Emirates', countryCode: 'AE', region: 'Middle East', airlines: ['EK', 'EY', 'G9', '3L', 'FZ', 'BG', 'BS', '6E', 'IX', 'PK'] },
  { code: 'DOH', name: 'Hamad International Airport', city: 'Doha', country: 'Qatar', countryCode: 'QA', region: 'Middle East', airlines: ['QR', 'BG', 'BS', 'BA', 'AA', 'IB', 'AY', 'MH', 'UL', 'JL', 'AI', '6E'] },
  { code: 'JED', name: 'King Abdulaziz International Airport', city: 'Jeddah', country: 'Saudi Arabia', countryCode: 'SA', region: 'Middle East', airlines: ['SV', 'XY', 'RX', 'F3', 'BG', 'BS', 'EK', 'QR', 'TK', 'MS', 'PK', 'AI', 'MH', 'GA'] },
  { code: 'RUH', name: 'King Khalid International Airport', city: 'Riyadh', country: 'Saudi Arabia', countryCode: 'SA', region: 'Middle East', airlines: ['SV', 'XY', 'RX', 'F3', 'BG', 'BS', 'EK', 'QR', 'EY', 'TK', 'BA', 'LH', 'AF', 'MS'] },
  { code: 'DMM', name: 'King Fahd International Airport', city: 'Dammam', country: 'Saudi Arabia', countryCode: 'SA', region: 'Middle East', airlines: ['SV', 'XY', 'RX', 'F3', 'BG', 'EK', 'QR', 'GF', 'AI', '6E', 'TK'] },
  { code: 'MED', name: 'Prince Mohammad Bin Abdulaziz Airport', city: 'Madinah', country: 'Saudi Arabia', countryCode: 'SA', region: 'Middle East', airlines: ['SV', 'XY', 'RX', 'F3', 'BG', 'EK', 'QR', 'TK', 'MS', 'PK'] },
  { code: 'MCT', name: 'Muscat International Airport', city: 'Muscat', country: 'Oman', countryCode: 'OM', region: 'Middle East', airlines: ['WY', 'OV', 'BG', 'BS', 'EK', 'QR', 'EY', 'AI', 'IX', 'TK'] },
  { code: 'SLL', name: 'Salalah Airport', city: 'Salalah', country: 'Oman', countryCode: 'OM', region: 'Middle East', airlines: ['WY', 'OV', 'QR', 'FZ', 'G9'] },
  { code: 'KWI', name: 'Kuwait International Airport', city: 'Kuwait City', country: 'Kuwait', countryCode: 'KW', region: 'Middle East', airlines: ['J9', 'KU', 'BG', 'BS', 'EK', 'QR', 'EY', 'TK', 'BA', 'LH'] },
  { code: 'BAH', name: 'Bahrain International Airport', city: 'Manama', country: 'Bahrain', countryCode: 'BH', region: 'Middle East', airlines: ['ES*', 'GF', 'EK', 'QR', 'EY', 'SV', 'BA', 'TK', 'AI'] },
  { code: 'AMM', name: 'Queen Alia International Airport', city: 'Amman', country: 'Jordan', countryCode: 'JO', region: 'Middle East', airlines: ['R5', 'RJ', 'EK', 'QR', 'EY', 'TK', 'LH', 'BA', 'AF'] },
  { code: 'BEY', name: 'Rafic Hariri International Airport', city: 'Beirut', country: 'Lebanon', countryCode: 'LB', region: 'Middle East', airlines: ['ME', 'EK', 'QR', 'EY', 'TK', 'AF', 'LH'] },
  { code: 'IKA', name: 'Imam Khomeini International Airport', city: 'Tehran', country: 'Iran', countryCode: 'IR', region: 'Middle East', airlines: ['IR', 'B9', 'EP', 'QR', 'EK', 'FZ', 'TK'] },
  { code: 'BGW', name: 'Baghdad International Airport', city: 'Baghdad', country: 'Iraq', countryCode: 'IQ', region: 'Middle East', airlines: ['IF', 'QR', 'EK', 'FZ', 'TK', 'RJ', 'ME'] },
  { code: 'TLV', name: 'Ben Gurion Airport', city: 'Tel Aviv', country: 'Israel', countryCode: 'IL', region: 'Middle East', airlines: ['IZ', '5C', 'LY', '6H', 'BA', 'LH', 'AF', 'KL', 'UA', 'DL', 'ET'] },
  { code: 'DAM', name: 'Damascus International Airport', city: 'Damascus', country: 'Syria', countryCode: 'SY', region: 'Middle East', airlines: ['RB', 'ME', 'RJ'] },
  { code: 'CCU', name: 'Netaji Subhas Chandra Bose International Airport', city: 'Kolkata', country: 'India', countryCode: 'IN', region: 'South Asia', airlines: ['AI', '6E', 'IX', 'QP', 'SG', 'UK', 'BG', 'BS', 'VQ', '2A', 'EK', 'QR', 'SQ', 'TG', 'UL', 'KB'] },
  { code: 'DEL', name: 'Indira Gandhi International Airport', city: 'New Delhi', country: 'India', countryCode: 'IN', region: 'South Asia', airlines: ['AI', '6E', 'IX', 'QP', 'SG', 'UK', 'BG', 'EK', 'QR', 'EY', 'SQ', 'TG', 'BA', 'VS', 'LH', 'AF', 'KL', 'UA', 'AC', 'NH', 'JL', 'ET'] },
  { code: 'BOM', name: 'Chhatrapati Shivaji Maharaj International Airport', city: 'Mumbai', country: 'India', countryCode: 'IN', region: 'South Asia', airlines: ['AI', '6E', 'IX', 'QP', 'SG', 'UK', 'EK', 'QR', 'EY', 'SQ', 'BA', 'VS', 'LH', 'AF', 'KL', 'DL', 'CX', 'ET'] },
  { code: 'MAA', name: 'Chennai International Airport', city: 'Chennai', country: 'India', countryCode: 'IN', region: 'South Asia', airlines: ['AI', '6E', 'IX', 'QP', 'SG', 'UK', 'BS', 'EK', 'QR', 'SQ', 'MH', 'AK', 'UL', 'BA', 'LH'] },
  { code: 'BLR', name: 'Kempegowda International Airport', city: 'Bengaluru', country: 'India', countryCode: 'IN', region: 'South Asia', airlines: ['AI', '6E', 'IX', 'QP', 'SG', 'UK', 'EK', 'QR', 'EY', 'SQ', 'MH', 'BA', 'LH', 'AF', 'KL', 'JL', 'CX'] },
  { code: 'HYD', name: 'Rajiv Gandhi International Airport', city: 'Hyderabad', country: 'India', countryCode: 'IN', region: 'South Asia', airlines: ['AI', '6E', 'IX', 'QP', 'SG', 'UK', 'EK', 'QR', 'EY', 'SQ', 'MH', 'BA', 'LH'] },
  { code: 'CMB', name: 'Bandaranaike International Airport', city: 'Colombo', country: 'Sri Lanka', countryCode: 'LK', region: 'South Asia', airlines: ['UL', 'SQ', 'MH', 'AK', 'EK', 'QR', 'EY', 'TK', 'AI', '6E'] },
  { code: 'MLE', name: 'Velana International Airport', city: 'Male', country: 'Maldives', countryCode: 'MV', region: 'South Asia', airlines: ['BS', 'UL', 'SQ', 'EK', 'QR', 'EY', 'TK', 'BA', 'LH', 'AI', '6E'] },
  { code: 'KTM', name: 'Tribhuvan International Airport', city: 'Kathmandu', country: 'Nepal', countryCode: 'NP', region: 'South Asia', airlines: ['H9', 'BG', 'AI', '6E', 'QR', 'FZ', 'G9', 'TK', 'TG', 'SQ', 'MH', 'CZ', 'CA'] },
  { code: 'KHI', name: 'Jinnah International Airport', city: 'Karachi', country: 'Pakistan', countryCode: 'PK', region: 'South Asia', airlines: ['PK', 'PA', 'EK', 'QR', 'EY', 'SV', 'TK', 'FZ', 'G9'] },
  { code: 'LHE', name: 'Allama Iqbal International Airport', city: 'Lahore', country: 'Pakistan', countryCode: 'PK', region: 'South Asia', airlines: ['PK', 'PA', 'EK', 'QR', 'EY', 'SV', 'TK', 'BA', 'VS'] },
  { code: 'ISB', name: 'Islamabad International Airport', city: 'Islamabad', country: 'Pakistan', countryCode: 'PK', region: 'South Asia', airlines: ['PK', 'PA', 'EK', 'QR', 'EY', 'SV', 'TK', 'BA', 'VS'] },
  { code: 'PBH', name: 'Paro International Airport', city: 'Paro', country: 'Bhutan', countryCode: 'BT', region: 'South Asia', airlines: ['KB', 'BG', 'AI'] },
  { code: 'KBL', name: 'Kabul International Airport', city: 'Kabul', country: 'Afghanistan', countryCode: 'AF', region: 'South Asia', airlines: ['RQ', 'FZ', 'G9', 'TK'] },
  { code: 'SIN', name: 'Singapore Changi Airport', city: 'Singapore', country: 'Singapore', countryCode: 'SG', region: 'Asia Pacific', airlines: ['SQ', 'TR', 'BG', 'BS', 'MH', 'AK', 'TG', 'CX', 'JL', 'NH', 'BA', 'QF', 'LH', 'AF', 'KL', 'UA', 'EK', 'QR'] },
  { code: 'KUL', name: 'Kuala Lumpur International Airport', city: 'Kuala Lumpur', country: 'Malaysia', countryCode: 'MY', region: 'Asia Pacific', airlines: ['MH', 'AK', 'OD', 'BG', 'BS', 'SQ', 'TG', 'EK', 'QR', 'EY', 'TK', 'BA', 'KL', 'CX', 'JL'] },
  { code: 'PEN', name: 'Penang International Airport', city: 'Penang', country: 'Malaysia', countryCode: 'MY', region: 'Asia Pacific', airlines: ['MH', 'AK', 'OD', 'SQ', 'TR', 'TG', 'CX'] },
  { code: 'BKK', name: 'Suvarnabhumi Airport', city: 'Bangkok', country: 'Thailand', countryCode: 'TH', region: 'Asia Pacific', airlines: ['TG', 'PG', 'DD', 'FD', 'SL', 'BG', 'BS', 'SQ', 'MH', 'EK', 'QR', 'EY', 'TK', 'LH', 'LX', 'OS', 'AF', 'KL', 'CX', 'JL', 'NH', 'KE'] },
  { code: 'DMK', name: 'Don Mueang International Airport', city: 'Bangkok', country: 'Thailand', countryCode: 'TH', region: 'Asia Pacific', airlines: ['TG', 'PG', 'DD', 'FD', 'SL', 'AK', 'OD', 'TR', 'VJ'] },
  { code: 'HKT', name: 'Phuket International Airport', city: 'Phuket', country: 'Thailand', countryCode: 'TH', region: 'Asia Pacific', airlines: ['TG', 'PG', 'DD', 'FD', 'SL', 'SQ', 'MH', 'AK', 'EK', 'QR', 'EY'] },
  { code: 'CAN', name: 'Guangzhou Baiyun International Airport', city: 'Guangzhou', country: 'China', countryCode: 'CN', region: 'Asia Pacific', airlines: ['9H', 'CA', 'GT', 'JD', 'EU', 'CK', 'MU', 'G5', 'CF', 'CZ', 'KN', 'FU', 'GX', 'HU', 'NS', 'JG', 'HO', 'KY', 'GJ', '8L', 'BK', 'QW', 'DR', 'O3', 'SC', 'FM', 'ZH', '3U', 'Y8', 'GS', 'UQ', 'PN', 'MF', 'TV', 'YG', 'BG', 'BS', 'SQ', 'TG', 'EK', 'QR', 'TK', 'AF', 'ET'] },
  { code: 'PEK', name: 'Beijing Capital International Airport', city: 'Beijing', country: 'China', countryCode: 'CN', region: 'Asia Pacific', airlines: ['9H', 'CA', 'GT', 'JD', 'EU', 'CK', 'MU', 'G5', 'CF', 'CZ', 'KN', 'FU', 'GX', 'HU', 'NS', 'JG', 'HO', 'KY', 'GJ', '8L', 'BK', 'QW', 'DR', 'O3', 'SC', 'FM', 'ZH', '3U', 'Y8', 'GS', 'UQ', 'PN', 'MF', 'TV', 'YG', 'SQ', 'EK', 'QR', 'LH', 'AF', 'KL', 'JL', 'NH', 'KE', 'UA', 'AC'] },
  { code: 'PKX', name: 'Beijing Daxing International Airport', city: 'Beijing', country: 'China', countryCode: 'CN', region: 'Asia Pacific', airlines: ['9H', 'CA', 'GT', 'JD', 'EU', 'CK', 'MU', 'G5', 'CF', 'CZ', 'KN', 'FU', 'GX', 'HU', 'NS', 'JG', 'HO', 'KY', 'GJ', '8L', 'BK', 'QW', 'DR', 'O3', 'SC', 'FM', 'ZH', '3U', 'Y8', 'GS', 'UQ', 'PN', 'MF', 'TV', 'YG', 'BA', 'QR', 'EY', 'MH'] },
  { code: 'PVG', name: 'Shanghai Pudong International Airport', city: 'Shanghai', country: 'China', countryCode: 'CN', region: 'Asia Pacific', airlines: ['9H', 'CA', 'GT', 'JD', 'EU', 'CK', 'MU', 'G5', 'CF', 'CZ', 'KN', 'FU', 'GX', 'HU', 'NS', 'JG', 'HO', 'KY', 'GJ', '8L', 'BK', 'QW', 'DR', 'O3', 'SC', 'FM', 'ZH', '3U', 'Y8', 'GS', 'UQ', 'PN', 'MF', 'TV', 'YG', 'SQ', 'CX', 'JL', 'NH', 'KE', 'EK', 'QR', 'BA', 'VS', 'LH', 'AF', 'KL', 'AA', 'DL', 'UA'] },
  { code: 'KMG', name: 'Kunming Changshui International Airport', city: 'Kunming', country: 'China', countryCode: 'CN', region: 'Asia Pacific', airlines: ['9H', 'CA', 'GT', 'JD', 'EU', 'CK', 'MU', 'G5', 'CF', 'CZ', 'KN', 'FU', 'GX', 'HU', 'NS', 'JG', 'HO', 'KY', 'GJ', '8L', 'BK', 'QW', 'DR', 'O3', 'SC', 'FM', 'ZH', '3U', 'Y8', 'GS', 'UQ', 'PN', 'MF', 'TV', 'YG', 'TG', 'SQ'] },
  { code: 'TFU', name: 'Chengdu Tianfu International Airport', city: 'Chengdu', country: 'China', countryCode: 'CN', region: 'Asia Pacific', airlines: ['9H', 'CA', 'GT', 'JD', 'EU', 'CK', 'MU', 'G5', 'CF', 'CZ', 'KN', 'FU', 'GX', 'HU', 'NS', 'JG', 'HO', 'KY', 'GJ', '8L', 'BK', 'QW', 'DR', 'O3', 'SC', 'FM', 'ZH', '3U', 'Y8', 'GS', 'UQ', 'PN', 'MF', 'TV', 'YG', 'QR', 'TG', 'SQ', 'ET'] },
  { code: 'SZX', name: 'Shenzhen Bao\'an International Airport', city: 'Shenzhen', country: 'China', countryCode: 'CN', region: 'Asia Pacific', airlines: ['9H', 'CA', 'GT', 'JD', 'EU', 'CK', 'MU', 'G5', 'CF', 'CZ', 'KN', 'FU', 'GX', 'HU', 'NS', 'JG', 'HO', 'KY', 'GJ', '8L', 'BK', 'QW', 'DR', 'O3', 'SC', 'FM', 'ZH', '3U', 'Y8', 'GS', 'UQ', 'PN', 'MF', 'TV', 'YG', 'SQ', 'MH', 'KE', 'EK'] },
  { code: 'HKG', name: 'Hong Kong International Airport', city: 'Hong Kong', country: 'Hong Kong (SAR)', countryCode: 'HK', region: 'Asia Pacific', airlines: ['CX', 'LD', 'HB', 'RH', 'HX', 'UO', 'SQ', 'TG', 'MH', 'JL', 'NH', 'KE', 'EK', 'QR', 'BA', 'LH', 'LX', 'AF', 'KL', 'UA', 'AC', 'QF'] },
  { code: 'MFM', name: 'Macau International Airport', city: 'Macau', country: 'Macao (SAR)', countryCode: 'MO', region: 'Asia Pacific', airlines: ['NX', 'AK', 'BR', 'SQ', 'TG', 'KE', 'PR'] },
  { code: 'NRT', name: 'Narita International Airport', city: 'Tokyo', country: 'Japan', countryCode: 'JP', region: 'Asia Pacific', airlines: ['JL', 'NH', 'NU', 'KZ', 'BG', 'SQ', 'TG', 'MH', 'CX', 'KE', 'OZ', 'EK', 'QR', 'ET', 'AA', 'DL', 'UA', 'AC', 'QF'] },
  { code: 'HND', name: 'Tokyo Haneda Airport', city: 'Tokyo', country: 'Japan', countryCode: 'JP', region: 'Asia Pacific', airlines: ['JL', 'NH', 'NU', 'KZ', 'SQ', 'TG', 'CX', 'KE', 'OZ', 'EK', 'QR', 'BA', 'LH', 'AF', 'AY', 'AA', 'DL', 'UA', 'AC', 'QF'] },
  { code: 'KIX', name: 'Kansai International Airport', city: 'Osaka', country: 'Japan', countryCode: 'JP', region: 'Asia Pacific', airlines: ['JL', 'NH', 'NU', 'KZ', 'SQ', 'TG', 'MH', 'CX', 'KE', 'OZ', 'EK', 'QR', 'AF', 'KL'] },
  { code: 'ICN', name: 'Incheon International Airport', city: 'Seoul', country: 'South Korea', countryCode: 'KR', region: 'Asia Pacific', airlines: ['KE', 'KJ', 'YP', 'OZ', 'ZE', '7C', 'LJ', 'TW', 'SQ', 'TG', 'MH', 'CX', 'JL', 'NH', 'EK', 'QR', 'EY', 'TK', 'LH', 'AF', 'KL', 'AA', 'DL', 'UA', 'AC', 'QF'] },
  { code: 'GMP', name: 'Gimpo International Airport', city: 'Seoul', country: 'South Korea', countryCode: 'KR', region: 'Asia Pacific', airlines: ['KE', 'KJ', 'YP', 'OZ', 'ZE', '7C', 'LJ', 'TW', 'JL', 'NH', 'BR', 'CI'] },
  { code: 'TPE', name: 'Taiwan Taoyuan International Airport', city: 'Taipei', country: 'Chinese Taipei', countryCode: 'TW', region: 'Asia Pacific', airlines: ['CI', 'BR', 'AE', 'JX', 'B7', 'CX', 'SQ', 'TG', 'MH', 'JL', 'NH', 'KE', 'EK', 'TK', 'KL', 'UA', 'AC'] },
  { code: 'SGN', name: 'Tan Son Nhat International Airport', city: 'Ho Chi Minh City', country: 'Viet Nam', countryCode: 'VN', region: 'Asia Pacific', airlines: ['QH', 'VJ', 'VN', 'SQ', 'TG', 'MH', 'AK', 'CX', 'JL', 'NH', 'KE', 'EK', 'QR', 'TK', 'AF'] },
  { code: 'HAN', name: 'Noi Bai International Airport', city: 'Hanoi', country: 'Viet Nam', countryCode: 'VN', region: 'Asia Pacific', airlines: ['QH', 'VJ', 'VN', 'SQ', 'TG', 'MH', 'AK', 'CX', 'JL', 'NH', 'KE', 'QR', 'TK'] },
  { code: 'MNL', name: 'Ninoy Aquino International Airport', city: 'Manila', country: 'Philippines', countryCode: 'PH', region: 'Asia Pacific', airlines: ['5J', '2P', 'PR', 'SQ', 'MH', 'TG', 'CX', 'JL', 'NH', 'KE', 'EK', 'QR', 'EY', 'SV', 'TK', 'KL', 'UA', 'QF'] },
  { code: 'CEB', name: 'Mactan–Cebu International Airport', city: 'Cebu', country: 'Philippines', countryCode: 'PH', region: 'Asia Pacific', airlines: ['5J', '2P', 'PR', 'SQ', 'KE', 'OZ', 'CX', 'EK'] },
  { code: 'CGK', name: 'Soekarno-Hatta International Airport', city: 'Jakarta', country: 'Indonesia', countryCode: 'ID', region: 'Asia Pacific', airlines: ['0B', 'ID', 'QG', 'GA', 'JT', 'SQ', 'MH', 'AK', 'TG', 'CX', 'JL', 'NH', 'KE', 'EK', 'QR', 'EY', 'SV', 'TK', 'KL', 'QF'] },
  { code: 'DPS', name: 'Ngurah Rai International Airport', city: 'Bali (Denpasar)', country: 'Indonesia', countryCode: 'ID', region: 'Asia Pacific', airlines: ['0B', 'ID', 'QG', 'GA', 'JT', 'SQ', 'MH', 'AK', 'TG', 'CX', 'KE', 'EK', 'QR', 'TK', 'KL', 'QF', 'VA'] },
  { code: 'BWN', name: 'Brunei International Airport', city: 'Bandar Seri Begawan', country: 'Brunei', countryCode: 'BN', region: 'Asia Pacific', airlines: ['BI', 'SQ', 'MH', 'AK'] },
  { code: 'PNH', name: 'Phnom Penh International Airport', city: 'Phnom Penh', country: 'Cambodia', countryCode: 'KH', region: 'Asia Pacific', airlines: ['K6', 'KR', 'SQ', 'MH', 'AK', 'TG', 'CZ', 'VN'] },
  { code: 'VTE', name: 'Wattay International Airport', city: 'Vientiane', country: 'Laos', countryCode: 'LA', region: 'Asia Pacific', airlines: ['QV', 'TG', 'VN', 'AK', 'CZ'] },
  { code: 'RGN', name: 'Yangon International Airport', city: 'Yangon', country: 'Myanmar', countryCode: 'MM', region: 'Asia Pacific', airlines: ['8M', 'UB', 'SQ', 'TG', 'MH', 'AK', 'BG'] },
  { code: 'FNJ', name: 'Pyongyang Sunan International Airport', city: 'Pyongyang', country: 'North Korea', countryCode: 'KP', region: 'Asia Pacific', airlines: ['JS', 'CA'] },
  { code: 'UBN', name: 'Chinggis Khaan International Airport', city: 'Ulaanbaatar', country: 'Mongolia', countryCode: 'MN', region: 'Asia Pacific', airlines: ['M0', 'OM', 'KE', 'OZ', 'TK', 'CA'] },
  { code: 'ALA', name: 'Almaty International Airport', city: 'Almaty', country: 'Kazakhstan', countryCode: 'KZ', region: 'Asia Pacific', airlines: ['KC', 'FS', 'IQ', 'DV', 'TK', 'QR', 'LH', 'CZ'] },
  { code: 'NQZ', name: 'Nursultan Nazarbayev International Airport', city: 'Astana', country: 'Kazakhstan', countryCode: 'KZ', region: 'Asia Pacific', airlines: ['KC', 'FS', 'IQ', 'DV', 'TK', 'FZ', 'LH'] },
  { code: 'TAS', name: 'Tashkent International Airport', city: 'Tashkent', country: 'Uzbekistan', countryCode: 'UZ', region: 'Asia Pacific', airlines: ['HY', 'TK', 'QR', 'FZ', 'KE', 'SU'] },
  { code: 'DYU', name: 'Dushanbe International Airport', city: 'Dushanbe', country: 'Tajikistan', countryCode: 'TJ', region: 'Asia Pacific', airlines: ['SZ', 'TK', 'FZ', 'KC'] },
  { code: 'GYD', name: 'Heydar Aliyev International Airport', city: 'Baku', country: 'Azerbaijan', countryCode: 'AZ', region: 'Asia Pacific', airlines: ['J2', '7L', 'TK', 'QR', 'FZ', 'LH'] },
  { code: 'SYD', name: 'Sydney Kingsford Smith Airport', city: 'Sydney', country: 'Australia', countryCode: 'AU', region: 'Asia Pacific', airlines: ['QF', 'FC', 'ON', 'VA', 'SQ', 'MH', 'TG', 'CX', 'JL', 'NH', 'KE', 'EK', 'QR', 'EY', 'BA', 'UA', 'AC', 'AA', 'DL', 'NZ'] },
  { code: 'MEL', name: 'Melbourne Airport', city: 'Melbourne', country: 'Australia', countryCode: 'AU', region: 'Asia Pacific', airlines: ['QF', 'FC', 'ON', 'VA', 'SQ', 'MH', 'TG', 'CX', 'JL', 'EK', 'QR', 'EY', 'TK', 'UA', 'NZ'] },
  { code: 'BNE', name: 'Brisbane Airport', city: 'Brisbane', country: 'Australia', countryCode: 'AU', region: 'Asia Pacific', airlines: ['QF', 'FC', 'ON', 'VA', 'SQ', 'CX', 'EK', 'QR', 'NZ', 'FJ', 'UA'] },
  { code: 'AKL', name: 'Auckland Airport', city: 'Auckland', country: 'New Zealand', countryCode: 'NZ', region: 'Asia Pacific', airlines: ['NZ', 'QF', 'SQ', 'MH', 'CX', 'EK', 'QR', 'AA', 'DL', 'UA', 'AC', 'FJ'] },
  { code: 'NAN', name: 'Nadi International Airport', city: 'Nadi', country: 'Fiji', countryCode: 'FJ', region: 'Asia Pacific', airlines: ['FJ', 'QF', 'NZ', 'VA', 'SB', 'PX', 'IE'] },
  { code: 'POM', name: 'Jacksons International Airport', city: 'Port Moresby', country: 'Papua New Guinea', countryCode: 'PG', region: 'Asia Pacific', airlines: ['PX', 'QF', 'PR', 'FJ'] },
  { code: 'HIR', name: 'Honiara International Airport', city: 'Honiara', country: 'Solomon Islands', countryCode: 'SB', region: 'Asia Pacific', airlines: ['IE', 'QF', 'FJ', 'PX'] },
  { code: 'VLI', name: 'Bauerfield International Airport', city: 'Port Vila', country: 'Vanuatu', countryCode: 'VU', region: 'Asia Pacific', airlines: ['NF', 'QF', 'VA', 'NZ', 'FJ', 'SB'] },
  { code: 'NOU', name: 'La Tontouta International Airport', city: 'Nouméa', country: 'New Caledonia', countryCode: 'NC', region: 'Asia Pacific', airlines: ['TY', 'SB', 'AF', 'QF', 'NZ'] },
  { code: 'PPT', name: 'Faa\'a International Airport', city: 'Papeete', country: 'French Polynesia', countryCode: 'PF', region: 'Asia Pacific', airlines: ['VT', 'TN', 'AF', 'NZ', 'UA', 'DL'] },
  { code: 'LHR', name: 'London Heathrow Airport', city: 'London', country: 'United Kingdom', countryCode: 'GB', region: 'Europe', airlines: ['BA', 'D0', 'LM', 'VS', 'U2', 'BG', 'EK', 'QR', 'EY', 'SV', 'SQ', 'TG', 'MH', 'TK', 'LH', 'LX', 'OS', 'AF', 'KL', 'IB', 'AY', 'SK', 'TP', 'EI', 'AA', 'DL', 'UA', 'AC', 'QF', 'CX', 'JL', 'NH', 'AI'] },
  { code: 'LGW', name: 'London Gatwick Airport', city: 'London', country: 'United Kingdom', countryCode: 'GB', region: 'Europe', airlines: ['BA', 'D0', 'LM', 'VS', 'U2', 'EK', 'QR', 'TK', 'W6', 'TP', 'CA', 'MU', 'WS'] },
  { code: 'MAN', name: 'Manchester Airport', city: 'Manchester', country: 'United Kingdom', countryCode: 'GB', region: 'Europe', airlines: ['BA', 'D0', 'LM', 'VS', 'U2', 'BG', 'EK', 'QR', 'EY', 'SV', 'SQ', 'TK', 'LH', 'AF', 'KL', 'FR'] },
  { code: 'IST', name: 'Istanbul Airport', city: 'Istanbul', country: 'Türkiye', countryCode: 'TR', region: 'Europe', airlines: ['TK', 'VF', 'B5', 'XC', 'FH', 'MB', '4M', 'PC', '2S', 'XQ', 'TI*', 'GO*', 'EK', 'QR', 'SV', 'SQ', 'MH', 'BA', 'LH', 'AF', 'KL', 'AZ', 'LO', 'KE'] },
  { code: 'SAW', name: 'Sabiha Gokcen International Airport', city: 'Istanbul', country: 'Türkiye', countryCode: 'TR', region: 'Europe', airlines: ['TK', 'VF', 'B5', 'XC', 'FH', 'MB', '4M', 'PC', '2S', 'XQ', 'TI*', 'GO*', 'FZ', 'G9', 'J9', 'XY', 'QR', 'EK'] },
  { code: 'AYT', name: 'Antalya Airport', city: 'Antalya', country: 'Türkiye', countryCode: 'TR', region: 'Europe', airlines: ['TK', 'VF', 'B5', 'XC', 'FH', 'MB', '4M', 'PC', '2S', 'XQ', 'TI*', 'GO*', 'LH', 'BA', 'OS', 'LX', 'FZ', 'QR'] },
  { code: 'CDG', name: 'Paris Charles de Gaulle Airport', city: 'Paris', country: 'France', countryCode: 'FR', region: 'Europe', airlines: ['AF', 'GP', '5O', 'UU', 'XK', '8R', 'CE', 'SS', 'BF', 'B0', 'EK', 'QR', 'EY', 'SV', 'SQ', 'TG', 'CX', 'JL', 'NH', 'KE', 'TK', 'LH', 'BA', 'KL', 'AA', 'DL', 'UA', 'AC', 'AI'] },
  { code: 'FRA', name: 'Frankfurt Airport', city: 'Frankfurt', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['LH', 'DE', '4Y', 'EW', 'ZQ', 'VL', 'CL', 'X3', 'SQ', 'TG', 'CX', 'JL', 'NH', 'KE', 'OZ', 'EK', 'QR', 'EY', 'SV', 'TK', 'BA', 'AF', 'KL', 'UA', 'AC', 'AA', 'DL', 'AI', 'LX', 'OS', 'LO', 'SK'] },
  { code: 'MUC', name: 'Munich Airport', city: 'Munich', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['LH', 'DE', '4Y', 'EW', 'ZQ', 'VL', 'CL', 'X3', 'SQ', 'TG', 'NH', 'EK', 'QR', 'EY', 'TK', 'BA', 'AF', 'KL', 'UA', 'AC', 'DL', 'LX', 'OS', 'LO', 'SK'] },
  { code: 'BER', name: 'Berlin Brandenburg Airport', city: 'Berlin', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['LH', 'EW', 'DE', 'X3', '4Y', 'VL', 'CL', 'LX', 'OS', 'KL', 'AF', 'BA', 'SK', 'LO', 'AZ', 'TK', 'QR'] },
  { code: 'HAM', name: 'Hamburg Airport', city: 'Hamburg', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['LH', 'EW', 'DE', 'X3', '4Y', 'CL', 'LX', 'OS', 'KL', 'AF', 'BA', 'SK', 'LO', 'TK'] },
  { code: 'DUS', name: 'Düsseldorf Airport', city: 'Düsseldorf', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['LH', 'EW', 'DE', 'X3', '4Y', 'CL', 'LX', 'OS', 'KL', 'AF', 'BA', 'SK', 'LO', 'TK', 'EK', 'QR'] },
  { code: 'CGN', name: 'Cologne Bonn Airport', city: 'Cologne', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['EW', 'LH', 'X3', 'DE', 'CL', 'OS', 'LX', 'KL', 'BA', 'TK', 'PC'] },
  { code: 'STR', name: 'Stuttgart Airport', city: 'Stuttgart', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['EW', 'LH', 'DE', 'X3', '4Y', 'CL', 'LX', 'OS', 'KL', 'AF', 'BA', 'SK', 'TK'] },
  { code: 'NUE', name: 'Nuremberg Airport', city: 'Nuremberg', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['LH', 'EW', 'DE', 'X3', 'CL', 'KL', 'AF', 'OS', 'LX', 'TK'] },
  { code: 'HAJ', name: 'Hannover Airport', city: 'Hannover', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['LH', 'EW', 'DE', 'X3', 'CL', 'KL', 'AF', 'OS', 'LX', 'BA', 'SK', 'TK'] },
  { code: 'BRE', name: 'Bremen Airport', city: 'Bremen', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['LH', 'EW', 'CL', 'KL', 'LX', 'OS', 'TK'] },
  { code: 'LEJ', name: 'Leipzig/Halle Airport', city: 'Leipzig', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['LH', 'EW', 'DE', 'X3', 'CL', 'OS', 'LX', 'TK'] },
  { code: 'DRS', name: 'Dresden Airport', city: 'Dresden', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['LH', 'EW', 'DE', 'CL', 'LX', 'OS', 'KL'] },
  { code: 'DTM', name: 'Dortmund Airport', city: 'Dortmund', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['EW', 'LH', 'DE', 'X3', 'CL', 'W6', 'FR', 'OS', 'LX'] },
  { code: 'FMO', name: 'Münster Osnabrück Airport', city: 'Münster', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['LH', 'EW', 'DE', 'X3', 'CL', 'OS', 'TK'] },
  { code: 'FKB', name: 'Karlsruhe/Baden-Baden Airport', city: 'Karlsruhe', country: 'Germany', countryCode: 'DE', region: 'Europe', airlines: ['EW', 'LH', 'X3', 'DE', 'FR', 'OS'] },
  { code: 'AMS', name: 'Amsterdam Airport Schiphol', city: 'Amsterdam', country: 'Netherlands', countryCode: 'NL', region: 'Europe', airlines: ['KL', 'MP', 'EK', 'QR', 'EY', 'SQ', 'CX', 'KE', 'TK', 'BA', 'LH', 'AF', 'DL', 'UA', 'AC', 'AI'] },
  { code: 'FCO', name: 'Leonardo da Vinci–Fiumicino Airport', city: 'Rome', country: 'Italy', countryCode: 'IT', region: 'Europe', airlines: ['XZ', 'EN', 'AZ', 'NO', 'M4', 'BG', 'EK', 'QR', 'EY', 'SV', 'SQ', 'TG', 'TK', 'BA', 'LH', 'AF', 'KL', 'IB', 'AA', 'DL', 'UA', 'AC'] },
  { code: 'MXP', name: 'Milan Malpensa Airport', city: 'Milan', country: 'Italy', countryCode: 'IT', region: 'Europe', airlines: ['XZ', 'EN', 'AZ', 'NO', 'M4', 'EK', 'QR', 'EY', 'SV', 'SQ', 'TK', 'BA', 'LH', 'AF', 'KL', 'AA', 'DL', 'UA'] },
  { code: 'MAD', name: 'Adolfo Suarez Madrid–Barajas Airport', city: 'Madrid', country: 'Spain', countryCode: 'ES', region: 'Europe', airlines: ['UX', 'YW', 'LAV', 'NT', 'IB', 'E9', 'LL', 'PUE', 'P6', 'WT', 'V7', 'VY', 'EB', '2W', 'EK', 'QR', 'EY', 'TK', 'BA', 'LH', 'AF', 'KL', 'AA', 'DL', 'UA', 'AM', 'LA', 'AV'] },
  { code: 'BCN', name: 'Josep Tarradellas Barcelona–El Prat Airport', city: 'Barcelona', country: 'Spain', countryCode: 'ES', region: 'Europe', airlines: ['UX', 'YW', 'LAV', 'NT', 'IB', 'E9', 'LL', 'PUE', 'P6', 'WT', 'V7', 'VY', 'EB', '2W', 'EK', 'QR', 'SQ', 'TK', 'BA', 'LH', 'AF', 'KL', 'AA', 'DL', 'UA', 'AC'] },
  { code: 'ZRH', name: 'Zurich Airport', city: 'Zurich', country: 'Switzerland', countryCode: 'CH', region: 'Europe', airlines: ['CS', 'WK', 'LX', 'LH', 'OS', 'EK', 'QR', 'EY', 'SQ', 'TG', 'CX', 'TK', 'BA', 'AF', 'KL', 'AA', 'DL', 'UA', 'AC'] },
  { code: 'GVA', name: 'Geneva Airport', city: 'Geneva', country: 'Switzerland', countryCode: 'CH', region: 'Europe', airlines: ['CS', 'WK', 'LX', 'BA', 'AF', 'KL', 'LH', 'EK', 'QR', 'EY', 'SV', 'TK', 'UA', 'AC'] },
  { code: 'VIE', name: 'Vienna International Airport', city: 'Vienna', country: 'Austria', countryCode: 'AT', region: 'Europe', airlines: ['OS', 'LH', 'LX', 'EK', 'QR', 'EY', 'BR', 'CA', 'NH', 'KE', 'TK', 'BA', 'AF', 'KL', 'AC'] },
  { code: 'BRU', name: 'Brussels Airport', city: 'Brussels', country: 'Belgium', countryCode: 'BE', region: 'Europe', airlines: ['3V', 'SN', 'X7', 'LH', 'EK', 'QR', 'EY', 'NH', 'TG', 'TK', 'BA', 'AF', 'KL', 'UA', 'AC', 'DL'] },
  { code: 'LIS', name: 'Humberto Delgado Airport', city: 'Lisbon', country: 'Portugal', countryCode: 'PT', region: 'Europe', airlines: ['S4', 'YU', '5K*', '6O', 'NI*', 'SP', 'TP', 'WI', 'IB', 'EK', 'QR', 'TK', 'BA', 'LH', 'AF', 'KL', 'AA', 'DL', 'UA', 'AC', 'LA'] },
  { code: 'DUB', name: 'Dublin Airport', city: 'Dublin', country: 'Ireland', countryCode: 'IE', region: 'Europe', airlines: ['5H', 'EI', 'WX', 'FR', 'BA', 'LH', 'AF', 'KL', 'EK', 'QR', 'EY', 'TK', 'AA', 'DL', 'UA', 'AC'] },
  { code: 'HEL', name: 'Helsinki-Vantaa Airport', city: 'Helsinki', country: 'Finland', countryCode: 'FI', region: 'Europe', airlines: ['AY', 'N7', 'SK', 'LH', 'BA', 'AF', 'KL', 'QR', 'TK', 'JL'] },
  { code: 'ARN', name: 'Stockholm Arlanda Airport', city: 'Stockholm', country: 'Sweden', countryCode: 'SE', region: 'Europe', airlines: ['TF*', 'HP', 'SK', 'AY', 'LH', 'BA', 'AF', 'KL', 'EK', 'QR', 'TK', 'TG', 'UA', 'DL'] },
  { code: 'CPH', name: 'Copenhagen Airport', city: 'Copenhagen', country: 'Denmark', countryCode: 'DK', region: 'Europe', airlines: ['W2', 'JP*', 'SK', 'LH', 'BA', 'AF', 'KL', 'EK', 'QR', 'SQ', 'TG', 'TK', 'AA', 'DL', 'AC'] },
  { code: 'OSL', name: 'Oslo Airport', city: 'Oslo', country: 'Norway', countryCode: 'NO', region: 'Europe', airlines: ['WF', 'SK', 'LH', 'BA', 'AF', 'KL', 'EK', 'QR', 'TK', 'TG'] },
  { code: 'WAW', name: 'Warsaw Chopin Airport', city: 'Warsaw', country: 'Poland', countryCode: 'PL', region: 'Europe', airlines: ['LO', 'LH', 'BA', 'AF', 'KL', 'EK', 'QR', 'TK'] },
  { code: 'ATH', name: 'Athens International Airport', city: 'Athens', country: 'Greece', countryCode: 'GR', region: 'Europe', airlines: ['A3', 'BZ', 'O8', 'OA', 'GQ', 'EK', 'QR', 'EY', 'SV', 'SQ', 'TK', 'BA', 'LH', 'AF', 'KL', 'AA', 'DL', 'UA', 'AC'] },
  { code: 'PRG', name: 'Vaclav Havel Airport Prague', city: 'Prague', country: 'Czechia', countryCode: 'CZ', region: 'Europe', airlines: ['QS', 'LH', 'BA', 'AF', 'KL', 'EK', 'QR', 'TK', 'KE', 'BR'] },
  { code: 'MSQ', name: 'Minsk National Airport', city: 'Minsk', country: 'Belarus', countryCode: 'BY', region: 'Europe', airlines: ['B2', 'TK', 'FZ', 'SU'] },
  { code: 'SOF', name: 'Sofia Airport', city: 'Sofia', country: 'Bulgaria', countryCode: 'BG', region: 'Europe', airlines: ['FB', '3E', 'F6*', 'LH', 'OS', 'BA', 'AF', 'TK', 'QR', 'W6'] },
  { code: 'ZAG', name: 'Franjo Tuđman Airport', city: 'Zagreb', country: 'Croatia', countryCode: 'HR', region: 'Europe', airlines: ['OU', 'LH', 'OS', 'AF', 'KL', 'BA', 'TK', 'QR'] },
  { code: 'LCA', name: 'Larnaca International Airport', city: 'Larnaca', country: 'Cyprus', countryCode: 'CY', region: 'Europe', airlines: ['CY', 'U8', 'BA', 'LH', 'OS', 'EK', 'QR', 'A3'] },
  { code: 'FAE', name: 'Vágar Airport', city: 'Sørvágur', country: 'Faroe Islands', countryCode: 'FO', region: 'Europe', airlines: ['RC', 'SK'] },
  { code: 'TBS', name: 'Shota Rustaveli Tbilisi International Airport', city: 'Tbilisi', country: 'Georgia', countryCode: 'GE', region: 'Europe', airlines: ['D4', 'A9', 'TK', 'QR', 'FZ', 'LH', 'AF'] },
  { code: 'GOH', name: 'Nuuk Airport', city: 'Nuuk', country: 'Greenland', countryCode: 'GL', region: 'Europe', airlines: ['GL', 'FI'] },
  { code: 'BUD', name: 'Budapest Ferenc Liszt International Airport', city: 'Budapest', country: 'Hungary', countryCode: 'HU', region: 'Europe', airlines: ['W6', 'LH', 'AF', 'KL', 'BA', 'TK', 'QR', 'EK'] },
  { code: 'KEF', name: 'Keflavík International Airport', city: 'Reykjavík', country: 'Iceland', countryCode: 'IS', region: 'Europe', airlines: ['CC', 'FI', 'BA', 'LH', 'SK', 'UA', 'DL', 'AC'] },
  { code: 'RIX', name: 'Riga International Airport', city: 'Riga', country: 'Latvia', countryCode: 'LV', region: 'Europe', airlines: ['BT', 'LH', 'AY', 'TK', 'FR'] },
  { code: 'VNO', name: 'Vilnius Čiurlionis International Airport', city: 'Vilnius', country: 'Lithuania', countryCode: 'LT', region: 'Europe', airlines: ['X9', 'R6*', 'GW*', 'HN*', 'KJ*', 'LH', 'AY', 'BT', 'SK', 'TK'] },
  { code: 'LUX', name: 'Luxembourg Airport', city: 'Luxembourg', country: 'Luxembourg', countryCode: 'LU', region: 'Europe', airlines: ['CV', 'LG', 'LH', 'AF', 'KL', 'BA', 'LX'] },
  { code: 'MLA', name: 'Malta International Airport', city: 'Luqa / Valletta', country: 'Malta', countryCode: 'MT', region: 'Europe', airlines: ['RE', '4X', '3L*', 'KM', 'LYX', 'VO', 'LH', 'BA', 'AF', 'EK', 'QR', 'TK'] },
  { code: 'RMO', name: 'Chișinău Eugen Doga International Airport', city: 'Chișinău', country: 'Moldova', countryCode: 'MD', region: 'Europe', airlines: ['5F', 'TK', 'OS', 'LO', 'RO'] },
  { code: 'TGD', name: 'Podgorica Airport', city: 'Podgorica', country: 'Montenegro', countryCode: 'ME', region: 'Europe', airlines: ['4O', 'TK', 'OS', 'JU'] },
  { code: 'OTP', name: 'Henri Coandă International Airport', city: 'Bucharest', country: 'Romania', countryCode: 'RO', region: 'Europe', airlines: ['V3', 'DN', 'H3', 'RO', 'LH', 'AF', 'KL', 'BA', 'OS', 'TK', 'QR'] },
  { code: 'SVO', name: 'Sheremetyevo International Airport', city: 'Moscow', country: 'Russia', countryCode: 'RU', region: 'Europe', airlines: ['SU', 'EO', 'Y7', 'N4', 'FV', '7R', 'S7', '5N', 'UT', 'U6', 'TK', 'EK', 'QR', 'CA', 'MU', 'CZ'] },
  { code: 'BEG', name: 'Belgrade Nikola Tesla Airport', city: 'Belgrade', country: 'Serbia', countryCode: 'RS', region: 'Europe', airlines: ['JU', 'LH', 'AF', 'KL', 'TK', 'QR', 'FZ'] },
  { code: 'KBP', name: 'Boryspil International Airport', city: 'Kyiv', country: 'Ukraine', countryCode: 'UA', region: 'Europe', airlines: ['PQ', 'LH', 'AF', 'KL', 'TK', 'LO'] },
  // Expanded EU-27 & Europe Airports
  { code: 'TLL', name: 'Lennart Meri Tallinn Airport', city: 'Tallinn', country: 'Estonia', countryCode: 'EE', region: 'Europe', airlines: ['BT', 'AY', 'LH', 'LO', 'SK', 'FR', 'W6', 'TK'] },
  { code: 'BTS', name: 'M. R. Štefánik Airport', city: 'Bratislava', country: 'Slovakia', countryCode: 'SK', region: 'Europe', airlines: ['QS', 'FR', 'W6', 'OS', 'LH', 'LO'] },
  { code: 'LJU', name: 'Ljubljana Jože Pučnik Airport', city: 'Ljubljana', country: 'Slovenia', countryCode: 'SI', region: 'Europe', airlines: ['LH', 'OS', 'LX', 'AF', 'OU', 'JU', 'TK', 'LO', 'KL'] },
  { code: 'TIA', name: 'Tirana International Airport', city: 'Tirana', country: 'Albania', countryCode: 'AL', region: 'Europe', airlines: ['ZB', 'W6', 'FR', 'LH', 'OS', 'AZ', 'A3', 'TK', 'JU'] },
  { code: 'SJJ', name: 'Sarajevo International Airport', city: 'Sarajevo', country: 'Bosnia and Herzegovina', countryCode: 'BA', region: 'Europe', airlines: ['OS', 'LH', 'OU', 'JU', 'TK', 'PC', 'FZ', 'W6'] },
  { code: 'SKP', name: 'Skopje International Airport', city: 'Skopje', country: 'North Macedonia', countryCode: 'MK', region: 'Europe', airlines: ['W6', 'OS', 'LH', 'OU', 'JU', 'TK', 'PC', 'A3'] },
  { code: 'EVN', name: 'Zvartnots International Airport', city: 'Yerevan', country: 'Armenia', countryCode: 'AM', region: 'Europe', airlines: ['6A', 'LH', 'OS', 'AF', 'W6', 'A3', 'QR', 'FZ', 'TK'] },
  { code: 'ORY', name: 'Paris Orly Airport', city: 'Paris', country: 'France', countryCode: 'FR', region: 'Europe', airlines: ['AF', 'TO', 'SS', 'BF', 'VY', 'IB', 'TP', 'AZ', 'U2', 'AT', 'TU'] },
  { code: 'NCE', name: 'Nice Côte d\'Azur Airport', city: 'Nice', country: 'France', countryCode: 'FR', region: 'Europe', airlines: ['AF', 'TO', 'U2', 'LH', 'LX', 'OS', 'KL', 'BA', 'AZ', 'IB', 'SK', 'EK', 'TK'] },
  { code: 'MRS', name: 'Marseille Provence Airport', city: 'Marseille', country: 'France', countryCode: 'FR', region: 'Europe', airlines: ['AF', 'TO', 'FR', 'U2', 'LH', 'KL', 'SN', 'LX', 'IB', 'TK', 'AT'] },
  { code: 'TLS', name: 'Toulouse–Blagnac Airport', city: 'Toulouse', country: 'France', countryCode: 'FR', region: 'Europe', airlines: ['AF', 'TO', 'U2', 'FR', 'LH', 'KL', 'SN', 'IB', 'TP', 'BA', 'TK'] },
  { code: 'LYS', name: 'Lyon–Saint-Exupéry Airport', city: 'Lyon', country: 'France', countryCode: 'FR', region: 'Europe', airlines: ['AF', 'TO', 'U2', 'LH', 'LX', 'OS', 'KL', 'SN', 'BA', 'IB', 'TP', 'AZ', 'TK', 'EK'] },
  { code: 'LIN', name: 'Milan Linate Airport', city: 'Milan', country: 'Italy', countryCode: 'IT', region: 'Europe', airlines: ['AZ', 'LH', 'AF', 'KL', 'BA', 'IB', 'SN', 'OS', 'LX', 'U2', 'SK'] },
  { code: 'VCE', name: 'Venice Marco Polo Airport', city: 'Venice', country: 'Italy', countryCode: 'IT', region: 'Europe', airlines: ['AZ', 'EN', 'LH', 'OS', 'LX', 'AF', 'KL', 'BA', 'IB', 'U2', 'FR', 'TK', 'EK', 'QR'] },
  { code: 'NAP', name: 'Naples International Airport', city: 'Naples', country: 'Italy', countryCode: 'IT', region: 'Europe', airlines: ['AZ', 'U2', 'FR', 'LH', 'AF', 'KL', 'BA', 'IB', 'LX', 'OS', 'TK'] },
  { code: 'PMI', name: 'Palma de Mallorca Airport', city: 'Palma de Mallorca', country: 'Spain', countryCode: 'ES', region: 'Europe', airlines: ['IB', 'UX', 'VY', 'YW', 'LH', 'EW', 'DE', 'U2', 'FR', 'BA', 'LX', 'OS', 'KL', 'AF'] },
  { code: 'AGP', name: 'Málaga-Costa del Sol Airport', city: 'Málaga', country: 'Spain', countryCode: 'ES', region: 'Europe', airlines: ['IB', 'VY', 'UX', 'FR', 'U2', 'LH', 'EW', 'KL', 'AF', 'BA', 'SK', 'LX', 'TK'] },
  { code: 'OPO', name: 'Francisco Sá Carneiro Airport', city: 'Porto', country: 'Portugal', countryCode: 'PT', region: 'Europe', airlines: ['TP', 'FR', 'U2', 'IB', 'LH', 'AF', 'KL', 'LX', 'SN', 'BA', 'TK'] },
  { code: 'KRK', name: 'Kraków John Paul II International Airport', city: 'Kraków', country: 'Poland', countryCode: 'PL', region: 'Europe', airlines: ['LO', 'FR', 'W6', 'LH', 'OS', 'LX', 'KL', 'AF', 'BA', 'SK', 'AY', 'TK'] },
  { code: 'GDN', name: 'Gdańsk Lech Wałęsa Airport', city: 'Gdańsk', country: 'Poland', countryCode: 'PL', region: 'Europe', airlines: ['LO', 'FR', 'W6', 'LH', 'SK', 'KL', 'AY', 'DY'] },
  { code: 'GOT', name: 'Göteborg Landvetter Airport', city: 'Gothenburg', country: 'Sweden', countryCode: 'SE', region: 'Europe', airlines: ['SK', 'DY', 'AY', 'LH', 'KL', 'AF', 'BA', 'LX', 'FR', 'TK'] },
  { code: 'BGO', name: 'Bergen Airport', city: 'Bergen', country: 'Norway', countryCode: 'NO', region: 'Europe', airlines: ['SK', 'DY', 'WF', 'KL', 'LH', 'BA', 'AY'] },
  { code: 'SPU', name: 'Split Airport', city: 'Split', country: 'Croatia', countryCode: 'HR', region: 'Europe', airlines: ['OU', 'LH', 'OS', 'EW', 'AF', 'KL', 'BA', 'U2', 'FR', 'SK'] },
  { code: 'SKG', name: 'Thessaloniki Airport', city: 'Thessaloniki', country: 'Greece', countryCode: 'GR', region: 'Europe', airlines: ['A3', 'GQ', 'OA', 'FR', 'LH', 'OS', 'LX', 'AF', 'BA', 'TK'] },
  { code: 'HER', name: 'Heraklion International Airport', city: 'Heraklion', country: 'Greece', countryCode: 'GR', region: 'Europe', airlines: ['A3', 'GQ', 'DE', 'X3', 'U2', 'FR', 'LH', 'OS', 'LX', 'AF', 'BA'] },
  { code: 'CLJ', name: 'Cluj Avram Iancu International Airport', city: 'Cluj-Napoca', country: 'Romania', countryCode: 'RO', region: 'Europe', airlines: ['RO', 'W6', 'LH', 'OS', 'LO', 'TK', 'FR'] },
  { code: 'VAR', name: 'Varna Airport', city: 'Varna', country: 'Bulgaria', countryCode: 'BG', region: 'Europe', airlines: ['FB', 'W6', 'OS', 'LH', 'TK', 'FR'] },
  { code: 'EDI', name: 'Edinburgh Airport', city: 'Edinburgh', country: 'United Kingdom', countryCode: 'GB', region: 'Europe', airlines: ['BA', 'U2', 'FR', 'LS', 'LM', 'EI', 'KL', 'AF', 'LH', 'SK', 'TK', 'QR', 'EK'] },
  { code: 'BHX', name: 'Birmingham Airport', city: 'Birmingham', country: 'United Kingdom', countryCode: 'GB', region: 'Europe', airlines: ['BA', 'U2', 'FR', 'LS', 'EI', 'KL', 'AF', 'LH', 'LX', 'TK', 'QR', 'EK', 'AI'] },
  { code: 'JFK', name: 'John F. Kennedy International Airport', city: 'New York', country: 'United States', countryCode: 'US', region: 'Americas', airlines: ['AA', 'DL', 'UA', 'GB', 'AS', 'G4', '5Y', '2D*', 'FX', 'F9', 'G6', 'HA', 'B6', 'N8', 'PO', 'WN', 'SY', '5X', 'EK', 'QR', 'EY', 'SV', 'SQ', 'TK', 'BA', 'VS', 'LH', 'LX', 'AF', 'KL', 'CX', 'JL', 'NH', 'KE', 'OZ', 'AI'] },
  { code: 'EWR', name: 'Newark Liberty International Airport', city: 'Newark / New York', country: 'United States', countryCode: 'US', region: 'Americas', airlines: ['AA', 'DL', 'UA', 'GB', 'AS', 'G4', '5Y', '2D*', 'FX', 'F9', 'G6', 'HA', 'B6', 'N8', 'PO', 'WN', 'SY', '5X', 'AC', 'BA', 'VS', 'LH', 'LX', 'OS', 'AF', 'EK', 'SQ', 'TK', 'AI', 'TP'] },
  { code: 'IAD', name: 'Washington Dulles International Airport', city: 'Washington, D.C.', country: 'United States', countryCode: 'US', region: 'Americas', airlines: ['AA', 'DL', 'UA', 'GB', 'AS', 'G4', '5Y', '2D*', 'FX', 'F9', 'G6', 'HA', 'B6', 'N8', 'PO', 'WN', 'SY', '5X', 'EK', 'QR', 'EY', 'SV', 'TK', 'BA', 'VS', 'LH', 'AF', 'KL', 'NH', 'KE', 'ET', 'AI'] },
  { code: 'ORD', name: 'O\'Hare International Airport', city: 'Chicago', country: 'United States', countryCode: 'US', region: 'Americas', airlines: ['AA', 'DL', 'UA', 'GB', 'AS', 'G4', '5Y', '2D*', 'FX', 'F9', 'G6', 'HA', 'B6', 'N8', 'PO', 'WN', 'SY', '5X', 'AC', 'EK', 'QR', 'EY', 'TK', 'BA', 'LH', 'AF', 'KL', 'JL', 'NH', 'KE', 'AI'] },
  { code: 'LAX', name: 'Los Angeles International Airport', city: 'Los Angeles', country: 'United States', countryCode: 'US', region: 'Americas', airlines: ['AA', 'DL', 'UA', 'GB', 'AS', 'G4', '5Y', '2D*', 'FX', 'F9', 'G6', 'HA', 'B6', 'N8', 'PO', 'WN', 'SY', '5X', 'AC', 'EK', 'QR', 'SQ', 'CX', 'JL', 'NH', 'KE', 'OZ', 'BR', 'CI', 'QF', 'NZ', 'BA', 'VS', 'LH', 'AF', 'KL', 'TK'] },
  { code: 'SFO', name: 'San Francisco International Airport', city: 'San Francisco', country: 'United States', countryCode: 'US', region: 'Americas', airlines: ['AA', 'DL', 'UA', 'GB', 'AS', 'G4', '5Y', '2D*', 'FX', 'F9', 'G6', 'HA', 'B6', 'N8', 'PO', 'WN', 'SY', '5X', 'AC', 'EK', 'QR', 'SQ', 'CX', 'JL', 'NH', 'KE', 'BR', 'CI', 'QF', 'NZ', 'BA', 'VS', 'LH', 'AF', 'KL', 'TK', 'AI'] },
  { code: 'MIA', name: 'Miami International Airport', city: 'Miami', country: 'United States', countryCode: 'US', region: 'Americas', airlines: ['AA', 'DL', 'UA', 'GB', 'AS', 'G4', '5Y', '2D*', 'FX', 'F9', 'G6', 'HA', 'B6', 'N8', 'PO', 'WN', 'SY', '5X', 'EK', 'QR', 'TK', 'BA', 'VS', 'LH', 'AF', 'IB', 'LA', 'AV', 'CM'] },
  { code: 'DFW', name: 'Dallas/Fort Worth International Airport', city: 'Dallas', country: 'United States', countryCode: 'US', region: 'Americas', airlines: ['AA', 'DL', 'UA', 'GB', 'AS', 'G4', '5Y', '2D*', 'FX', 'F9', 'G6', 'HA', 'B6', 'N8', 'PO', 'WN', 'SY', '5X', 'EK', 'QR', 'TK', 'BA', 'LH', 'AF', 'JL', 'KE', 'QF'] },
  { code: 'ATL', name: 'Hartsfield–Jackson Atlanta International Airport', city: 'Atlanta', country: 'United States', countryCode: 'US', region: 'Americas', airlines: ['AA', 'DL', 'UA', 'GB', 'AS', 'G4', '5Y', '2D*', 'FX', 'F9', 'G6', 'HA', 'B6', 'N8', 'PO', 'WN', 'SY', '5X', 'QR', 'TK', 'BA', 'VS', 'LH', 'AF', 'KL', 'KE'] },
  { code: 'BOS', name: 'Boston Logan International Airport', city: 'Boston', country: 'United States', countryCode: 'US', region: 'Americas', airlines: ['AA', 'DL', 'UA', 'GB', 'AS', 'G4', '5Y', '2D*', 'FX', 'F9', 'G6', 'HA', 'B6', 'N8', 'PO', 'WN', 'SY', '5X', 'AC', 'EK', 'QR', 'EY', 'TK', 'BA', 'VS', 'LH', 'AF', 'KL', 'JL', 'KE', 'CX'] },
  { code: 'YYZ', name: 'Toronto Pearson International Airport', city: 'Toronto', country: 'Canada', countryCode: 'CA', region: 'Americas', airlines: ['AC', 'TS', 'W8', 'PD', 'WS', 'BG', 'EK', 'QR', 'EY', 'SV', 'TK', 'BA', 'VS', 'LH', 'AF', 'KL', 'CX', 'JL', 'KE', 'BR', 'AI', 'PK'] },
  { code: 'YVR', name: 'Vancouver International Airport', city: 'Vancouver', country: 'Canada', countryCode: 'CA', region: 'Americas', airlines: ['AC', 'TS', 'W8', 'PD', 'WS', 'SQ', 'CX', 'JL', 'NH', 'KE', 'BR', 'CI', 'BA', 'LH', 'AF', 'KL', 'QF', 'NZ', 'AI'] },
  { code: 'YUL', name: 'Montréal–Trudeau International Airport', city: 'Montreal', country: 'Canada', countryCode: 'CA', region: 'Americas', airlines: ['AC', 'TS', 'W8', 'PD', 'WS', 'EK', 'QR', 'TK', 'BA', 'LH', 'AF', 'KL', 'LX', 'AT'] },
  { code: 'MEX', name: 'Mexico City International Airport', city: 'Mexico City', country: 'Mexico', countryCode: 'MX', region: 'Americas', airlines: ['AM', 'E7', 'M7', 'Y4', 'AA', 'DL', 'UA', 'AC', 'BA', 'LH', 'AF', 'KL', 'IB', 'LA', 'AV', 'EK', 'NH'] },
  { code: 'GRU', name: 'São Paulo/Guarulhos International Airport', city: 'São Paulo', country: 'Brazil', countryCode: 'BR', region: 'Americas', airlines: ['AD', 'G3', 'JJ', 'M3', 'LA', 'AV', 'CM', 'AA', 'DL', 'UA', 'AC', 'EK', 'QR', 'TK', 'BA', 'LH', 'AF', 'KL', 'IB', 'TP', 'ET'] },
  { code: 'EZE', name: 'Ministro Pistarini International Airport', city: 'Buenos Aires', country: 'Argentina', countryCode: 'AR', region: 'Americas', airlines: ['AR', 'WJ', 'AA', 'DL', 'UA', 'AC', 'BA', 'LH', 'AF', 'KL', 'IB', 'LA', 'CM', 'ET'] },
  { code: 'NAS', name: 'Lynden Pindling International Airport', city: 'Nassau', country: 'Bahamas', countryCode: 'BS', region: 'Americas', airlines: ['UP', 'AA', 'DL', 'UA', 'AC', 'BA'] },
  { code: 'VVI', name: 'Viru Viru International Airport', city: 'Santa Cruz de la Sierra', country: 'Bolivia', countryCode: 'BO', region: 'Americas', airlines: ['OB', 'AV', 'CM', 'LA', 'IB'] },
  { code: 'SCL', name: 'Arturo Merino Benítez International Airport', city: 'Santiago', country: 'Chile', countryCode: 'CL', region: 'Americas', airlines: ['JA', 'LA', 'UC', 'H2', 'AA', 'DL', 'UA', 'AC', 'BA', 'AF', 'KL', 'IB', 'QF', 'AV', 'CM'] },
  { code: 'BOG', name: 'El Dorado International Airport', city: 'Bogotá', country: 'Colombia', countryCode: 'CO', region: 'Americas', airlines: ['P5', 'AV', 'VE', 'J6', '4C', 'AA', 'DL', 'UA', 'AC', 'AF', 'KL', 'IB', 'LH', 'TK', 'CM', 'LA'] },
  { code: 'SJO', name: 'Juan Santamaría International Airport', city: 'San José', country: 'Costa Rica', countryCode: 'CR', region: 'Americas', airlines: ['LR', 'AA', 'DL', 'UA', 'AC', 'AF', 'KL', 'IB', 'LH', 'CM'] },
  { code: 'HAV', name: 'José Martí International Airport', city: 'Havana', country: 'Cuba', countryCode: 'CU', region: 'Americas', airlines: ['CU', 'AF', 'IB', 'UX', 'AM', 'CM', 'TK'] },
  { code: 'SDQ', name: 'Las Américas International Airport', city: 'Santo Domingo', country: 'Dominican Republic', countryCode: 'DO', region: 'Americas', airlines: ['DM', 'AA', 'DL', 'UA', 'IB', 'UX', 'AF', 'CM'] },
  { code: 'UIO', name: 'Mariscal Sucre International Airport', city: 'Quito', country: 'Ecuador', countryCode: 'EC', region: 'Americas', airlines: ['2K', 'XL', 'AA', 'DL', 'UA', 'IB', 'KL', 'CM'] },
  { code: 'SAL', name: 'El Salvador International Airport', city: 'San Salvador', country: 'El Salvador', countryCode: 'SV', region: 'Americas', airlines: ['TA', 'AA', 'DL', 'UA', 'AV', 'CM', 'IB'] },
  { code: 'PTP', name: 'Pointe-à-Pitre International Airport', city: 'Pointe-à-Pitre', country: 'Guadeloupe', countryCode: 'GP', region: 'Americas', airlines: ['TX', 'AF', 'AC'] },
  { code: 'GUA', name: 'La Aurora International Airport', city: 'Guatemala City', country: 'Guatemala', countryCode: 'GT', region: 'Americas', airlines: ['5U', 'AA', 'DL', 'UA', 'AM', 'AV', 'CM', 'IB'] },
  { code: 'PTY', name: 'Tocumen International Airport', city: 'Panama City', country: 'Panama', countryCode: 'PA', region: 'Americas', airlines: ['CM', 'AA', 'DL', 'UA', 'AF', 'KL', 'IB', 'LH', 'TK', 'AV'] },
  { code: 'ASU', name: 'Silvio Pettirossi International Airport', city: 'Asunción', country: 'Paraguay', countryCode: 'PY', region: 'Americas', airlines: ['PZ', 'ZP', 'CM', 'AV', 'AR', 'UX'] },
  { code: 'LIM', name: 'Jorge Chávez International Airport', city: 'Lima', country: 'Peru', countryCode: 'PE', region: 'Americas', airlines: ['JZ', 'LP', 'AA', 'DL', 'UA', 'AC', 'AF', 'KL', 'IB', 'CM', 'AV'] },
  { code: 'SXM', name: 'Princess Juliana International Airport', city: 'Philipsburg', country: 'Sint Maarten', countryCode: 'SX', region: 'Americas', airlines: ['WM', 'AA', 'DL', 'UA', 'AC', 'AF', 'KL', 'CM'] },
  { code: 'POS', name: 'Piarco International Airport', city: 'Port of Spain', country: 'Trinidad and Tobago', countryCode: 'TT', region: 'Americas', airlines: ['BW', 'AA', 'UA', 'AC', 'BA', 'KL', 'CM'] },
  { code: 'MVD', name: 'Carrasco International Airport', city: 'Montevideo', country: 'Uruguay', countryCode: 'UY', region: 'Americas', airlines: ['AR', 'LA', 'G3', 'AD', 'CM', 'AV', 'IB', 'AA'] },
  { code: 'SAP', name: 'Ramón Villeda Morales International Airport', city: 'San Pedro Sula', country: 'Honduras', countryCode: 'HN', region: 'Americas', airlines: ['AV', 'CM', 'AA', 'UA', 'DL', 'NK', 'VB'] },
  { code: 'MGA', name: 'Augusto C. Sandino International Airport', city: 'Managua', country: 'Nicaragua', countryCode: 'NI', region: 'Americas', airlines: ['AV', 'CM', 'AA', 'UA', 'AM', 'NK'] },
  { code: 'KIN', name: 'Norman Manley International Airport', city: 'Kingston', country: 'Jamaica', countryCode: 'JM', region: 'Americas', airlines: ['BW', 'AA', 'DL', 'UA', 'B6', 'AC', 'BA', 'VS'] },
  { code: 'EBB', name: 'Entebbe International Airport', city: 'Entebbe / Kampala', country: 'Uganda', countryCode: 'UG', region: 'Africa', airlines: ['UR', 'KQ', 'ET', 'QR', 'EK', 'TK', 'KL', 'SN', 'MS'] },
  { code: 'ABJ', name: 'Félix-Houphouët-Boigny International Airport', city: 'Abidjan', country: 'Côte d\'Ivoire', countryCode: 'CI', region: 'Africa', airlines: ['HF', 'AF', 'SN', 'TP', 'AT', 'ET', 'KQ', 'TK', 'QR'] },
  { code: 'CAI', name: 'Cairo International Airport', city: 'Cairo', country: 'Egypt', countryCode: 'EG', region: 'Africa', airlines: ['SM', 'UJ', 'MS', 'NP', 'UF', '4S', 'NE', 'EK', 'QR', 'EY', 'SV', 'G9', 'KU', 'RJ', 'TK', 'BA', 'LH', 'AF', 'KL', 'ET'] },
  { code: 'ADD', name: 'Addis Ababa Bole International Airport', city: 'Addis Ababa', country: 'Ethiopia', countryCode: 'ET', region: 'Africa', airlines: ['ET', 'EK', 'QR', 'SV', 'TK', 'KQ'] },
  { code: 'NBO', name: 'Jomo Kenyatta International Airport', city: 'Nairobi', country: 'Kenya', countryCode: 'KE', region: 'Africa', airlines: ['KQ', 'ET', 'EK', 'QR', 'TK', 'BA', 'LH', 'KL'] },
  { code: 'JNB', name: 'O.R. Tambo International Airport', city: 'Johannesburg', country: 'South Africa', countryCode: 'ZA', region: 'Africa', airlines: ['4Z', '5Z', 'GE', 'FA', 'SA', 'ET', 'KQ', 'EK', 'QR', 'SV', 'SQ', 'CX', 'TK', 'BA', 'VS', 'LH', 'AF', 'KL', 'QF', 'UA', 'DL'] },
  { code: 'CMN', name: 'Mohammed V International Airport', city: 'Casablanca', country: 'Morocco', countryCode: 'MA', region: 'Africa', airlines: ['AT', 'EK', 'QR', 'SV', 'TK', 'AF', 'IB', 'LH', 'AC'] },
  { code: 'ALG', name: 'Houari Boumediene Airport', city: 'Algiers', country: 'Algeria', countryCode: 'DZ', region: 'Africa', airlines: ['AH', 'SF', 'AF', 'TK', 'QR', 'EK', 'LH', 'MS', 'SV'] },
  { code: 'LAD', name: 'Quatro de Fevereiro International Airport', city: 'Luanda', country: 'Angola', countryCode: 'AO', region: 'Africa', airlines: ['DT', 'AF', 'LH', 'TP', 'ET', 'EK', 'QR'] },
  { code: 'GBE', name: 'Sir Seretse Khama International Airport', city: 'Gaborone', country: 'Botswana', countryCode: 'BW', region: 'Africa', airlines: ['BP', 'ET', 'SA', 'QR'] },
  { code: 'DLA', name: 'Douala International Airport', city: 'Douala', country: 'Cameroon', countryCode: 'CM', region: 'Africa', airlines: ['QC', 'AF', 'SN', 'ET', 'TK', 'KQ', 'AT'] },
  { code: 'LBV', name: 'Léon-Mba International Airport', city: 'Libreville', country: 'Gabon', countryCode: 'GA', region: 'Africa', airlines: ['J7', 'AF', 'ET', 'TK', 'AT'] },
  { code: 'ACC', name: 'Kotoka International Airport', city: 'Accra', country: 'Ghana', countryCode: 'GH', region: 'Africa', airlines: ['AW', 'BA', 'KL', 'DL', 'UA', 'EK', 'QR', 'TK', 'ET', 'KQ'] },
  { code: 'TNR', name: 'Ivato International Airport', city: 'Antananarivo', country: 'Madagascar', countryCode: 'MG', region: 'Africa', airlines: ['MD', 'AF', 'ET', 'KQ', 'MK'] },
  { code: 'NKC', name: 'Nouakchott–Oumtounsy International Airport', city: 'Nouakchott', country: 'Mauritania', countryCode: 'MR', region: 'Africa', airlines: ['L6', 'AF', 'AT', 'TK', 'TU'] },
  { code: 'MRU', name: 'Sir Seewoosagur Ramgoolam International Airport', city: 'Port Louis', country: 'Mauritius', countryCode: 'MU', region: 'Africa', airlines: ['MK', 'EK', 'TK', 'BA', 'AF', 'SA', 'KQ'] },
  { code: 'MPM', name: 'Maputo International Airport', city: 'Maputo', country: 'Mozambique', countryCode: 'MZ', region: 'Africa', airlines: ['TM', 'TP', 'ET', 'QR', 'SA', 'KQ'] },
  { code: 'WDH', name: 'Hosea Kutako International Airport', city: 'Windhoek', country: 'Namibia', countryCode: 'NA', region: 'Africa', airlines: ['WV', 'ET', 'SA', '4Z', 'LH'] },
  { code: 'LOS', name: 'Murtala Muhammed International Airport', city: 'Lagos', country: 'Nigeria', countryCode: 'NG', region: 'Africa', airlines: ['P4', 'QI', 'OF', 'UN', 'VK', 'BA', 'VS', 'AF', 'KL', 'LH', 'DL', 'UA', 'EK', 'QR', 'TK', 'ET', 'KQ', 'AT'] },
  { code: 'KGL', name: 'Kigali International Airport', city: 'Kigali', country: 'Rwanda', countryCode: 'RW', region: 'Africa', airlines: ['WB', 'QR', 'KL', 'SN', 'ET', 'KQ', 'TK'] },
  { code: 'DSS', name: 'Blaise Diagne International Airport', city: 'Dakar', country: 'Senegal', countryCode: 'SN', region: 'Africa', airlines: ['HC', 'AF', 'IB', 'SN', 'TP', 'TK', 'ET', 'AT', 'UA'] },
  { code: 'SEZ', name: 'Seychelles International Airport', city: 'Victoria / Mahé', country: 'Seychelles', countryCode: 'SC', region: 'Africa', airlines: ['HM', 'EK', 'QR', 'EY', 'ET', 'KQ', 'TK'] },
  { code: 'KRT', name: 'Khartoum International Airport', city: 'Khartoum', country: 'Sudan', countryCode: 'SD', region: 'Africa', airlines: ['J4', 'MS', 'SV', 'ET', 'TK', 'QR'] },
  { code: 'DAR', name: 'Julius Nyerere International Airport', city: 'Dar es Salaam', country: 'Tanzania', countryCode: 'TZ', region: 'Africa', airlines: ['TC', 'PW', 'EK', 'QR', 'FZ', 'KL', 'LX', 'ET', 'KQ', 'TK'] },
  { code: 'LFW', name: 'Gnassingbé Eyadéma International Airport', city: 'Lomé', country: 'Togo', countryCode: 'TG', region: 'Africa', airlines: ['KP', 'AF', 'SN', 'ET', 'AT'] },
  { code: 'TUN', name: 'Tunis–Carthage International Airport', city: 'Tunis', country: 'Tunisia', countryCode: 'TN', region: 'Africa', airlines: ['BJ', 'TU', 'AF', 'LH', 'AZ', 'TK', 'QR', 'EK', 'AT', 'MS'] },
  { code: 'LUN', name: 'Kenneth Kaunda International Airport', city: 'Lusaka', country: 'Zambia', countryCode: 'ZM', region: 'Africa', airlines: ['P0', 'EK', 'QR', 'ET', 'KQ', 'SA'] },
  { code: 'HRE', name: 'Robert Gabriel Mugabe International Airport', city: 'Harare', country: 'Zimbabwe', countryCode: 'ZW', region: 'Africa', airlines: ['FN', 'EK', 'QR', 'ET', 'KQ', 'SA'] },
];

export const HOTEL_DESTINATIONS: HotelDestinationEntry[] = [
  // Bangladesh
  { city: "Cox's Bazar", country: 'Bangladesh', countryCode: 'BD', airportCode: 'CXB', popularAreas: 'Marine Drive, Kolatoli Beach, Inani, Himchhari', region: 'Bangladesh' },
  { city: 'Dhaka', country: 'Bangladesh', countryCode: 'BD', airportCode: 'DAC', popularAreas: 'Gulshan, Banani, Baridhara, Uttara, Dhanmondi', region: 'Bangladesh' },
  { city: 'Sylhet', country: 'Bangladesh', countryCode: 'BD', airportCode: 'ZYL', popularAreas: 'Sreemangal, Jaflong, Shahjalal Upashahar', region: 'Bangladesh' },
  { city: 'Chattogram', country: 'Bangladesh', countryCode: 'BD', airportCode: 'CGP', popularAreas: 'Agrabad, Patenga, Nasirabad, GEC Circle', region: 'Bangladesh' },
  { city: 'Bandarban', country: 'Bangladesh', countryCode: 'BD', airportCode: 'CGP', popularAreas: 'Nilgiri, Chimbuk, Nilachal, Boga Lake', region: 'Bangladesh' },
  { city: 'Rangamati', country: 'Bangladesh', countryCode: 'BD', airportCode: 'CGP', popularAreas: 'Kaptai Lake, Sajek Valley, Hanging Bridge', region: 'Bangladesh' },
  { city: 'Kuakata', country: 'Bangladesh', countryCode: 'BD', airportCode: 'BZL', popularAreas: 'Kuakata Sea Beach, Lebur Char', region: 'Bangladesh' },
  { city: 'Khulna', country: 'Bangladesh', countryCode: 'BD', airportCode: 'JSR', popularAreas: 'Sundarbans Gateway, Shib Bari, Mongla', region: 'Bangladesh' },
  { city: 'Rajshahi', country: 'Bangladesh', countryCode: 'BD', airportCode: 'RJH', popularAreas: 'Padma Garden, Shaheb Bazar', region: 'Bangladesh' },

  // Middle East
  { city: 'Dubai', country: 'United Arab Emirates', countryCode: 'AE', airportCode: 'DXB', popularAreas: 'Downtown Dubai, Palm Jumeirah, Dubai Marina, Deira', region: 'Middle East' },
  { city: 'Abu Dhabi', country: 'United Arab Emirates', countryCode: 'AE', airportCode: 'AUH', popularAreas: 'Yas Island, Corniche, Saadiyat Island', region: 'Middle East' },
  { city: 'Doha', country: 'Qatar', countryCode: 'QA', airportCode: 'DOH', popularAreas: 'West Bay, The Pearl-Qatar, Souq Waqif, Lusail', region: 'Middle East' },
  { city: 'Makkah', country: 'Saudi Arabia', countryCode: 'SA', airportCode: 'JED', popularAreas: 'Al Haram Clock Tower, Ajyad, Ibrahim Al Khalil', region: 'Middle East' },
  { city: 'Madinah', country: 'Saudi Arabia', countryCode: 'SA', airportCode: 'MED', popularAreas: 'Al-Masjid an-Nabawi, Central Area, Quba', region: 'Middle East' },
  { city: 'Jeddah', country: 'Saudi Arabia', countryCode: 'SA', airportCode: 'JED', popularAreas: 'Al Corniche, Al Balad, Red Sea Mall', region: 'Middle East' },
  { city: 'Riyadh', country: 'Saudi Arabia', countryCode: 'SA', airportCode: 'RUH', popularAreas: 'Olaya District, Diplomatic Quarter, Boulevard World', region: 'Middle East' },
  { city: 'Muscat', country: 'Oman', countryCode: 'OM', airportCode: 'MCT', popularAreas: 'Al Qurum, Mutrah Corniche, Al Mouj', region: 'Middle East' },

  // South Asia
  { city: 'Kolkata', country: 'India', countryCode: 'IN', airportCode: 'CCU', popularAreas: 'Park Street, New Town, Salt Lake, Esplanade', region: 'South Asia' },
  { city: 'New Delhi', country: 'India', countryCode: 'IN', airportCode: 'DEL', popularAreas: 'Connaught Place, Aerocity, Chanakyapuri', region: 'South Asia' },
  { city: 'Mumbai', country: 'India', countryCode: 'IN', airportCode: 'BOM', popularAreas: 'Colaba, Bandra, Juhu Beach, BKC', region: 'South Asia' },
  { city: 'Goa', country: 'India', countryCode: 'IN', airportCode: 'GOI', popularAreas: 'Calangute, Baga Beach, Candolim, Panaji', region: 'South Asia' },
  { city: 'Kathmandu', country: 'Nepal', countryCode: 'NP', airportCode: 'KTM', popularAreas: 'Thamel, Durbar Marg, Boudhanath, Pokhara', region: 'South Asia' },
  { city: 'Colombo', country: 'Sri Lanka', countryCode: 'LK', airportCode: 'CMB', popularAreas: 'Galle Face, Cinnamon Gardens, Mount Lavinia', region: 'South Asia' },
  { city: 'Male', country: 'Maldives', countryCode: 'MV', airportCode: 'MLE', popularAreas: 'North Male Atoll, Maafushi, Hulhumale', region: 'South Asia' },

  // Asia Pacific
  { city: 'Bangkok', country: 'Thailand', countryCode: 'TH', airportCode: 'BKK', popularAreas: 'Sukhumvit, Siam, Silom, Riverside, Pratunam', region: 'Asia Pacific' },
  { city: 'Phuket', country: 'Thailand', countryCode: 'TH', airportCode: 'HKT', popularAreas: 'Patong Beach, Kata, Karon, Kamala', region: 'Asia Pacific' },
  { city: 'Kuala Lumpur', country: 'Malaysia', countryCode: 'MY', airportCode: 'KUL', popularAreas: 'KLCC Petronas, Bukit Bintang, KL Sentral', region: 'Asia Pacific' },
  { city: 'Langkawi', country: 'Malaysia', countryCode: 'MY', airportCode: 'LGK', popularAreas: 'Pantai Cenang, Kuah, Tanjung Rhu', region: 'Asia Pacific' },
  { city: 'Singapore', country: 'Singapore', countryCode: 'SG', airportCode: 'SIN', popularAreas: 'Marina Bay, Orchard Road, Sentosa, Bugis', region: 'Asia Pacific' },
  { city: 'Bali (Denpasar)', country: 'Indonesia', countryCode: 'ID', airportCode: 'DPS', popularAreas: 'Seminyak, Ubud, Nusa Dua, Kuta, Canggu', region: 'Asia Pacific' },
  { city: 'Jakarta', country: 'Indonesia', countryCode: 'ID', airportCode: 'CGK', popularAreas: 'SCBD, Menteng, Thamrin, Kemang', region: 'Asia Pacific' },
  { city: 'Tokyo', country: 'Japan', countryCode: 'JP', airportCode: 'HND', popularAreas: 'Shinjuku, Ginza, Shibuya, Asakusa, Tokyo Station', region: 'Asia Pacific' },
  { city: 'Kyoto', country: 'Japan', countryCode: 'JP', airportCode: 'KIX', popularAreas: 'Gion, Arashiyama, Kyoto Station', region: 'Asia Pacific' },
  { city: 'Seoul', country: 'South Korea', countryCode: 'KR', airportCode: 'ICN', popularAreas: 'Myeongdong, Gangnam, Hongdae, Insadong', region: 'Asia Pacific' },
  { city: 'Hong Kong', country: 'Hong Kong', countryCode: 'HK', airportCode: 'HKG', popularAreas: 'Tsim Sha Tsui, Central, Causeway Bay', region: 'Asia Pacific' },
  { city: 'Guangzhou', country: 'China', countryCode: 'CN', airportCode: 'CAN', popularAreas: 'Tianhe CBD, Yuexiu, Pazhou Canton Fair', region: 'Asia Pacific' },
  { city: 'Shanghai', country: 'China', countryCode: 'CN', airportCode: 'PVG', popularAreas: 'The Bund, Lujiazui, French Concession', region: 'Asia Pacific' },
  { city: 'Beijing', country: 'China', countryCode: 'CN', airportCode: 'PEK', popularAreas: 'Wangfujing, Chaoyang CBD, Sanlitun', region: 'Asia Pacific' },
  { city: 'Hanoi', country: 'Vietnam', countryCode: 'VN', airportCode: 'HAN', popularAreas: 'Old Quarter, Hoan Kiem Lake, West Lake', region: 'Asia Pacific' },
  { city: 'Ho Chi Minh City', country: 'Vietnam', countryCode: 'VN', airportCode: 'SGN', popularAreas: 'District 1, Ben Thanh, Nguyen Hue', region: 'Asia Pacific' },
  { city: 'Sydney', country: 'Australia', countryCode: 'AU', airportCode: 'SYD', popularAreas: 'Circular Quay, Darling Harbour, Bondi Beach', region: 'Asia Pacific' },
  { city: 'Melbourne', country: 'Australia', countryCode: 'AU', airportCode: 'MEL', popularAreas: 'CBD Southbank, Docklands, St Kilda', region: 'Asia Pacific' },

  // Europe
  { city: 'Istanbul', country: 'Turkey', countryCode: 'TR', airportCode: 'IST', popularAreas: 'Taksim, Sultanahmet, Bosphorus, Besiktas', region: 'Europe' },
  { city: 'London', country: 'United Kingdom', countryCode: 'GB', airportCode: 'LHR', popularAreas: 'Mayfair, Westminster, Kensington, Canary Wharf', region: 'Europe' },
  { city: 'Manchester', country: 'United Kingdom', countryCode: 'GB', airportCode: 'MAN', popularAreas: 'Spinningfields, Northern Quarter, Piccadilly', region: 'Europe' },
  { city: 'Paris', country: 'France', countryCode: 'FR', airportCode: 'CDG', popularAreas: 'Champs-Elysees, Le Marais, Louvre, Eiffel Tower', region: 'Europe' },
  { city: 'Rome', country: 'Italy', countryCode: 'IT', airportCode: 'FCO', popularAreas: 'Centro Storico, Piazza Navona, Termini', region: 'Europe' },
  { city: 'Milan', country: 'Italy', countryCode: 'IT', airportCode: 'MXP', popularAreas: 'Duomo, Brera, Porta Nuova', region: 'Europe' },
  { city: 'Zurich', country: 'Switzerland', countryCode: 'CH', airportCode: 'ZRH', popularAreas: 'Bahnhofstrasse, Lake Zurich, Old Town', region: 'Europe' },
  { city: 'Amsterdam', country: 'Netherlands', countryCode: 'NL', airportCode: 'AMS', popularAreas: 'Canal Ring, Museumplein, Dam Square', region: 'Europe' },
  { city: 'Frankfurt', country: 'Germany', countryCode: 'DE', airportCode: 'FRA', popularAreas: 'Innenstadt, Messe, Sachsenhausen', region: 'Europe' },
  { city: 'Barcelona', country: 'Spain', countryCode: 'ES', airportCode: 'BCN', popularAreas: 'Eixample, Gothic Quarter, Barceloneta', region: 'Europe' },
  { city: 'Madrid', country: 'Spain', countryCode: 'ES', airportCode: 'MAD', popularAreas: 'Salamanca, Sol, Gran Via', region: 'Europe' },
  { city: 'Vienna', country: 'Austria', countryCode: 'AT', airportCode: 'VIE', popularAreas: 'Innere Stadt, Ringstrasse, Belvedere', region: 'Europe' },
  { city: 'Athens', country: 'Greece', countryCode: 'GR', airportCode: 'ATH', popularAreas: 'Plaka, Syntagma, Acropolis', region: 'Europe' },

  // Americas & Africa
  { city: 'New York', country: 'United States', countryCode: 'US', airportCode: 'JFK', popularAreas: 'Midtown Manhattan, Times Square, SoHo, Financial District', region: 'Americas' },
  { city: 'Los Angeles', country: 'United States', countryCode: 'US', airportCode: 'LAX', popularAreas: 'Beverly Hills, Santa Monica, Downtown LA', region: 'Americas' },
  { city: 'Toronto', country: 'Canada', countryCode: 'CA', airportCode: 'YYZ', popularAreas: 'Downtown Toronto, Yorkville, Harbourfront', region: 'Americas' },
  { city: 'Vancouver', country: 'Canada', countryCode: 'CA', airportCode: 'YVR', popularAreas: 'Coal Harbour, Gastown, Yaletown', region: 'Americas' },
  { city: 'Cairo', country: 'Egypt', countryCode: 'EG', airportCode: 'CAI', popularAreas: 'Zamalek, Nile Corniche, Giza Pyramids', region: 'Africa' },
];

export interface RawAirportJsonEntry {
  iata_code?: string;
  code?: string;
  name?: string;
  municipality?: string;
  city?: string;
  iso_country?: string;
  countryCode?: string;
  country_name?: string;
  country?: string;
  type?: string;
  continent?: string;
  scheduled_service?: string;
}

interface IndexedAirportEntry {
  entry: IataAirportEntry;
  codeLower: string;
  cityLower: string;
  nameLower: string;
  countryVariants: string[];
  priorityBoost: number;
}

const REGION_FROM_CONTINENT: Record<string, IataAirportEntry['region']> = {
  AF: 'Africa',
  AS: 'Asia Pacific',
  EU: 'Europe',
  NA: 'Americas',
  SA: 'Americas',
  OC: 'Asia Pacific',
  AN: 'Asia Pacific',
};

const MIDDLE_EAST_CODES = new Set(['AE', 'QA', 'SA', 'OM', 'KW', 'BH', 'JO', 'LB', 'IR', 'IQ', 'IL', 'SY', 'YE', 'PS']);
const SOUTH_ASIA_CODES = new Set(['IN', 'PK', 'LK', 'NP', 'MV', 'BT', 'AF']);

function inferAirportRegion(countryCode: string, continent?: string): IataAirportEntry['region'] {
  const cc = (countryCode || '').toUpperCase();
  if (cc === 'BD') return 'Bangladesh';
  if (MIDDLE_EAST_CODES.has(cc)) return 'Middle East';
  if (SOUTH_ASIA_CODES.has(cc)) return 'South Asia';
  return REGION_FROM_CONTINENT[(continent || '').toUpperCase()] ?? 'Asia Pacific';
}

const AIRLINES_BY_COUNTRY_CODE: Map<string, string[]> = (() => {
  const map = new Map<string, string[]>();
  for (const al of IATA_AIRLINES) {
    const cc = (al.countryCode || '').toUpperCase();
    if (!cc) continue;
    const arr = map.get(cc) ?? [];
    if (arr.length < 10 && !arr.includes(al.code)) {
      arr.push(al.code);
      map.set(cc, arr);
    }
  }
  return map;
})();

const COUNTRY_NAME_BY_CODE: Map<string, string> = (() => {
  const map = new Map<string, string>();
  for (const al of IATA_AIRLINES) {
    if (al.countryCode && al.country && !map.has(al.countryCode.toUpperCase())) {
      map.set(al.countryCode.toUpperCase(), al.country);
    }
  }
  for (const ap of IATA_AIRPORTS) {
    if (ap.countryCode && ap.country) {
      map.set(ap.countryCode.toUpperCase(), ap.country);
    }
  }
  return map;
})();

let indexedAirports: IndexedAirportEntry[] = [];
let airportMap = new Map<string, IataAirportEntry>();
let mergedGlobalAirports: IataAirportEntry[] = [];
let globalLoadPromise: Promise<number> | null = null;
let globalLoadedFromJson = false;
const globalListeners = new Set<() => void>();

function toIndexed(entry: IataAirportEntry, priorityBoost: number): IndexedAirportEntry {
  return {
    entry,
    codeLower: entry.code.toLowerCase(),
    cityLower: entry.city.toLowerCase(),
    nameLower: entry.name.toLowerCase(),
    countryVariants: getCountrySearchVariants(entry.country),
    priorityBoost,
  };
}

function resetCuratedAirportIndex(): void {
  airportMap = new Map();
  indexedAirports = [];
  mergedGlobalAirports = [];
  for (const ap of IATA_AIRPORTS) {
    const code = ap.code.toUpperCase();
    if (!airportMap.has(code)) {
      airportMap.set(code, ap);
      mergedGlobalAirports.push(ap);
      indexedAirports.push(toIndexed(ap, 30));
    }
  }
}

resetCuratedAirportIndex();

export function mergeGlobalAirportRecords(rawList: RawAirportJsonEntry[]): number {
  if (!Array.isArray(rawList) || rawList.length === 0) return mergedGlobalAirports.length;
  let added = 0;
  for (const raw of rawList) {
    const code = String(raw.iata_code || raw.code || '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code) || airportMap.has(code)) continue;
    if (raw.type === 'closed') continue;

    const cc = String(raw.iso_country || raw.countryCode || '').trim().toUpperCase() || 'UN';
    const countryName =
      String(raw.country_name || raw.country || '').trim() ||
      COUNTRY_NAME_BY_CODE.get(cc) ||
      cc;
    const name = String(raw.name || `${code} Airport`).trim();
    const city = String(raw.municipality || raw.city || name || code).trim();
    const region = inferAirportRegion(cc, raw.continent);
    const carriers = AIRLINES_BY_COUNTRY_CODE.get(cc) ?? [];

    const entry: IataAirportEntry = {
      code,
      name,
      city,
      country: countryName,
      countryCode: cc,
      region,
      airlines: carriers,
    };

    const priorityBoost =
      raw.type === 'large_airport'
        ? 18
        : raw.type === 'medium_airport'
          ? (raw.scheduled_service === 'yes' ? 12 : 6)
          : raw.scheduled_service === 'yes'
            ? 4
            : 0;

    airportMap.set(code, entry);
    mergedGlobalAirports.push(entry);
    indexedAirports.push(toIndexed(entry, priorityBoost));
    added += 1;
  }

  if (added > 0) {
    globalLoadedFromJson = true;
    globalListeners.forEach((cb) => {
      try {
        cb();
      } catch {
        // ignore listener failure
      }
    });
  }
  return mergedGlobalAirports.length;
}

export async function ensureGlobalAirportsLoaded(): Promise<number> {
  if (globalLoadedFromJson) return mergedGlobalAirports.length;
  if (globalLoadPromise) return globalLoadPromise;
  if (typeof fetch !== 'function') return mergedGlobalAirports.length;

  globalLoadPromise = (async () => {
    const candidateUrls = [
      '/assets/airport-codes.json',
      '/assets/aistudio/airport-codes_eb25e94b.json',
    ];
    for (const url of candidateUrls) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const json = (await res.json()) as RawAirportJsonEntry[];
        if (Array.isArray(json) && json.length > 0) {
          return mergeGlobalAirportRecords(json);
        }
      } catch {
        // try next source
      }
    }
    return mergedGlobalAirports.length;
  })();

  return globalLoadPromise;
}

export function subscribeGlobalAirports(listener: () => void): () => void {
  globalListeners.add(listener);
  return () => {
    globalListeners.delete(listener);
  };
}

export function getAllAirports(): IataAirportEntry[] {
  return mergedGlobalAirports;
}

export function getGlobalAirportsCount(): number {
  return mergedGlobalAirports.length;
}

export function isGlobalAirportsDirectoryLoaded(): boolean {
  return globalLoadedFromJson;
}

export function findAirlineByCode(code: string): IataAirline | undefined {
  const target = (code || '').trim().toUpperCase();
  if (!target) return undefined;
  const clean = target.replace(/\*+$/, '');
  return (
    IATA_AIRLINES.find((a) => a.code === target || a.icao === target) ||
    IATA_AIRLINES.find((a) => a.code.replace(/\*+$/, '') === clean)
  );
}

const GENERIC_CARRIER_CODES = new Set([
  'MT',
  'MTI',
  'GL',
  'FL',
  'EC',
  'BU',
  'NA',
  'UN',
  'XX',
  'YY',
  'NONE',
  'TEST',
]);

const AIRLINE_NAME_ALIASES: Array<[string, string]> = [
  ['biman bangladesh', 'BG'],
  ['biman', 'BG'],
  ['us-bangla', 'BS'],
  ['us bangla', 'BS'],
  ['air astra', '2A'],
  ['novoair', 'VQ'],
  ['novo air', 'VQ'],
  ['emirates', 'EK'],
  ['qatar airways', 'QR'],
  ['qatar', 'QR'],
  ['etihad', 'EY'],
  ['saudia', 'SV'],
  ['saudi arabian', 'SV'],
  ['singapore airlines', 'SQ'],
  ['turkish airlines', 'TK'],
  ['malaysia airlines', 'MH'],
  ['batik air', 'OD'],
  ['malindo', 'OD'],
  ['thai airways', 'TG'],
  ['thai lion', 'SL'],
  ['thai airasia', 'FD'],
  ['airasia x', 'D7'],
  ['airasia', 'AK'],
  ['flydubai', 'FZ'],
  ['fly dubai', 'FZ'],
  ['air arabia abu dhabi', '3L'],
  ['air arabia', 'G9'],
  ['gulf air', 'GF'],
  ['kuwait airways', 'KU'],
  ['jazeera airways', 'J9'],
  ['oman air', 'WY'],
  ['salamair', 'OV'],
  ['salam air', 'OV'],
  ['air india express', 'IX'],
  ['air india', 'AI'],
  ['indigo', '6E'],
  ['vistara', 'UK'],
  ['spicejet', 'SG'],
  ['srilankan', 'UL'],
  ['drukair', 'KB'],
  ['druk air', 'KB'],
  ['himalaya airlines', 'H9'],
  ['china southern', 'CZ'],
  ['china eastern', 'MU'],
  ['cathay pacific', 'CX'],
  ['british airways', 'BA'],
  ['lufthansa', 'LH'],
  ['air france', 'AF'],
  ['klm', 'KL'],
  ['ethiopian', 'ET'],
  ['egyptair', 'MS'],
  ['flynas', 'XY'],
  ['flyadeal', 'F3'],
  ['scoot', 'TR'],
  ['korean air', 'KE'],
  ['asiana', 'OZ'],
  ['japan airlines', 'JL'],
  ['ana', 'NH'],
  ['qantas', 'QF'],
  ['united airlines', 'UA'],
  ['american airlines', 'AA'],
  ['delta air', 'DL'],
  ['air canada', 'AC'],
];

const SORTED_IATA_AIRLINES_BY_NAME = [...IATA_AIRLINES].sort((a, b) => b.name.length - a.name.length);

export function resolveAirlineCodeForBooking(params: {
  airlineCode?: string;
  airlineName?: string;
  flightNumber?: string;
  title?: string;
  subtitle?: string;
  provider?: string;
}): string {
  const rawCode = (params.airlineCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (rawCode && !GENERIC_CARRIER_CODES.has(rawCode)) {
    const matched = findAirlineByCode(rawCode);
    if (matched) return matched.code.replace(/\*+$/, '');
  }

  // Extract flight-number prefix e.g. "EK-585", "2A 451", "6E1852", "BS-141"
  const flightSources = [params.flightNumber, params.subtitle, params.title]
    .filter(Boolean)
    .join(' ');
  const prefixMatches = flightSources.matchAll(/\b([A-Z]{2}|[0-9][A-Z]|[A-Z][0-9])[-\s]?\d{2,4}\b/gi);
  for (const m of prefixMatches) {
    const cand = (m[1] || '').toUpperCase();
    if (!cand || GENERIC_CARRIER_CODES.has(cand)) continue;
    const matched = findAirlineByCode(cand);
    if (matched) return matched.code.replace(/\*+$/, '');
  }

  // Check explicit airline name, title, subtitle, and provider against curated aliases + all 386 IATA airlines
  const haystacks = [params.airlineName, params.title, params.subtitle, params.provider]
    .filter(Boolean)
    .map((s) => String(s).toLowerCase());

  for (const hay of haystacks) {
    for (const [alias, code] of AIRLINE_NAME_ALIASES) {
      if (hay.includes(alias)) return code;
    }
    for (const airline of SORTED_IATA_AIRLINES_BY_NAME) {
      const cleanName = airline.name.toLowerCase();
      if (cleanName.length >= 4 && hay.includes(cleanName)) {
        return airline.code.replace(/\*+$/, '');
      }
    }
  }

  if (rawCode && /^[A-Z0-9]{2}$/.test(rawCode) && !GENERIC_CARRIER_CODES.has(rawCode)) {
    return rawCode;
  }

  return 'MT';
}

export function findAirportByCode(code: string): IataAirportEntry | undefined {
  const target = (code || '').trim().toUpperCase();
  if (!target) return undefined;
  return airportMap.get(target);
}

export function searchIataAirlines(query: string, limit = 40): IataAirline[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return IATA_AIRLINES.slice(0, limit);
  const scored = IATA_AIRLINES.map((airline, idx) => {
    const code = airline.code.toLowerCase();
    const cleanCode = code.replace(/\*+$/, '');
    const prefix3 = (airline.prefix3 || '').toLowerCase();
    const icao = airline.icao.toLowerCase();
    const name = airline.name.toLowerCase();
    const countryVariants = getCountrySearchVariants(airline.country);
    let score = 0;
    if (code === q || cleanCode === q || icao === q || (prefix3 && prefix3 === q)) score = 100;
    else if (code.startsWith(q) || icao.startsWith(q)) score = 90;
    else if (name.startsWith(q)) score = 80;
    else if (countryVariants.some((cv) => cv.startsWith(q))) score = 70;
    else if (name.includes(q) || countryVariants.some((cv) => cv.includes(q)) || icao.includes(q) || (prefix3 && prefix3.includes(q))) score = 50;
    return { airline, score, idx };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.idx - b.idx);
  return scored.slice(0, limit).map((e) => e.airline);
}

export interface AirportAndAirlineSearchResult {
  matchedAirlines: IataAirline[];
  airports: IataAirportEntry[];
}

export function searchIataAirportsAndAirlines(query: string, limit = 60): AirportAndAirlineSearchResult {
  const q = (query || '').trim().toLowerCase();
  if (!q) {
    return {
      matchedAirlines: [],
      airports: mergedGlobalAirports.slice(0, limit),
    };
  }

  const matchedAirlines = searchIataAirlines(q, 10);
  const matchedAirlineCodes = new Set(matchedAirlines.map((a) => a.code));
  const matchedCountryCodes = new Set(matchedAirlines.map((a) => a.countryCode));

  const scoredAirports: Array<{ airport: IataAirportEntry; score: number }> = [];

  for (const idxItem of indexedAirports) {
    const { entry, codeLower, cityLower, nameLower, countryVariants, priorityBoost } = idxItem;
    let score = 0;

    if (codeLower === q) score = 200;
    else if (codeLower.startsWith(q)) score = 150;
    else if (cityLower === q) score = 135;
    else if (cityLower.startsWith(q)) score = 115;
    else if (countryVariants.some((cv) => cv === q)) score = 105;
    else if (countryVariants.some((cv) => cv.startsWith(q))) score = 95;
    else if (cityLower.includes(q) || nameLower.includes(q) || countryVariants.some((cv) => cv.includes(q))) score = 70;

    if (matchedAirlineCodes.size > 0 && entry.airlines.some((ac) => matchedAirlineCodes.has(ac))) {
      score = Math.max(score, 58);
      if (matchedCountryCodes.has(entry.countryCode)) {
        score += 20;
      }
    }

    if (score > 0) {
      scoredAirports.push({
        airport: entry,
        score: score + priorityBoost,
      });
    }
  }

  scoredAirports.sort((a, b) => b.score - a.score || a.airport.city.localeCompare(b.airport.city));

  return {
    matchedAirlines,
    airports: scoredAirports.slice(0, limit).map((e) => e.airport),
  };
}

export function searchHotelDestinations(query: string, limit = 40): HotelDestinationEntry[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return HOTEL_DESTINATIONS.slice(0, limit);
  const scored = HOTEL_DESTINATIONS.map((dest) => {
    const city = dest.city.toLowerCase();
    const countryVariants = getCountrySearchVariants(dest.country);
    const airportCode = dest.airportCode.toLowerCase();
    const areas = dest.popularAreas.toLowerCase();
    let score = 0;
    if (city === q || airportCode === q) score = 100;
    else if (city.startsWith(q)) score = 90;
    else if (countryVariants.some((cv) => cv.startsWith(q))) score = 80;
    else if (airportCode.startsWith(q)) score = 75;
    else if (city.includes(q) || countryVariants.some((cv) => cv.includes(q)) || areas.includes(q)) score = 55;
    return { dest, score };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.dest.city.localeCompare(b.dest.city));
  return scored.slice(0, limit).map((e) => e.dest);
}

export interface AirportTerminalResolution {
  terminal: string;
  road: string;
  label: string;
}

const AIRPORT_ROAD_DIRECTORY: Record<string, string> = {
  DAC: 'Airport Rd, Kurmitola, Dhaka',
  CXB: "Airport Rd, Kolatoli Link, Cox's Bazar",
  CGP: 'Patenga Airport Rd, Chattogram',
  ZYL: 'Airport Rd, Salutikor, Sylhet',
  SPD: 'Saidpur Airport Rd, Nilphamari',
  JSR: 'Jashore Airport Approach Rd',
  BZL: 'Airport Rd, Rahmatpur, Barishal',
  RJH: 'Airport Rd, Nowhata, Rajshahi',
  DXB: 'Airport Rd (Sheikh Rashid Rd), Dubai',
  SHJ: 'Airport Rd, Sharjah',
  AUH: 'Abu Dhabi Int\'l Airport Rd, Al Matar',
  DOH: 'F-Ring Airport Rd, Doha',
  JED: 'King Abdulaziz Airport Rd, Jeddah',
  RUH: 'Airport Rd, King Khalid Int\'l, Riyadh',
  DMM: 'King Fahd Int\'l Airport Rd, Dammam',
  MED: 'Airport Rd, Prince Mohammad Bin Abdulaziz, Madinah',
  MCT: 'Sultan Qaboos St / Airport Rd, Muscat',
  KWI: 'Airport Rd 55, Farwaniya, Kuwait',
  BAH: 'Airport Ave, Muharraq, Bahrain',
  SIN: 'Airport Blvd, Changi, Singapore',
  KUL: 'KLIA Expressway, Sepang, Kuala Lumpur',
  BKK: 'Suvarnabhumi 2 Rd, Bangkok',
  DMK: 'Vibhavadi Rangsit Rd, Don Mueang, Bangkok',
  CCU: 'Jessore Rd / Airport Gate 1, Kolkata',
  DEL: 'IGI Airport Approach Rd, New Delhi',
  BOM: 'Sahar Elevated Access Rd, Mumbai',
  MAA: 'GST Rd, Meenambakkam, Chennai',
  BLR: 'Kempegowda Int\'l Airport Rd, Bengaluru',
  HYD: 'RGIA Approach Rd, Shamshabad, Hyderabad',
  CMB: 'Canada Friendship Rd, Katunayake, Colombo',
  KTM: 'Ring Rd, Gaucharan, Kathmandu',
  MLE: 'Hulhule Island Causeway, Male',
  IST: 'Istanbul Airport Terminal Ave, Arnavutkoy',
  SAW: 'Sabiha Gokcen Airport Rd, Pendik, Istanbul',
  LHR: 'M4 Spur / Perimeter Rd, Heathrow, London',
  LGW: 'M23 Spur, Horley, London Gatwick',
  CDG: 'Autoroute A1 / Roissy Terminal Rd, Paris',
  FRA: 'B43 / Hugo-Eckener-Ring, Frankfurt',
  AMS: 'A4 / Schipholweg, Amsterdam',
  FCO: 'A91 / Via dell\'Aeroporto di Fiumicino, Rome',
  ZRH: 'Flughafenstrasse, Zurich',
  JFK: 'Van Wyck Expy (I-678), JFK, New York',
  EWR: 'US-1/9 / Brewster Rd, Newark',
  YYZ: 'Hwy 409 / Airport Rd, Toronto',
  HKG: 'Sky Plaza Rd, Chek Lap Kok, Hong Kong',
  CAN: 'Airport Ave, Baiyun, Guangzhou',
  PVG: 'Yingbin Expy, Pudong, Shanghai',
  PEK: 'Capital Airport Expy, Beijing',
  NRT: 'New Tokyo Int\'l Airport Expy, Narita',
  HND: 'Haneda Airport Ring Rd, Tokyo',
  ICN: 'Incheon Airport Expy, Incheon, Seoul',
  SYD: 'Airport Dr, Mascot, Sydney',
  MEL: 'Tullamarine Fwy, Melbourne',
};

function normalizeRawTerminalLabel(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (/terminal|concourse|gate|hall|pier/i.test(clean)) return clean;
  return `Terminal ${clean}`;
}

export function resolveAirportTerminalAndRoad(params: {
  airportCode: string;
  airlineCode?: string;
  isDomestic?: boolean;
  liveTerminal?: string;
  liveGate?: string;
  isTransitStop?: boolean;
}): AirportTerminalResolution {
  const code = (params.airportCode || '').trim().toUpperCase();
  const carrier = (params.airlineCode || '').trim().toUpperCase();
  const liveClean = params.liveTerminal ? normalizeRawTerminalLabel(params.liveTerminal) : '';
  const liveGate = params.liveGate?.trim();

  let terminal = liveClean;
  if (!terminal) {
    if (code === 'DAC') {
      if (params.isDomestic) {
        terminal = 'Domestic Terminal';
      } else if (['EK', 'QR', 'SQ', 'TK', 'BA', 'EY', 'SV', 'MH', 'TG'].includes(carrier)) {
        terminal = 'Terminal 1 (Int\'l)';
      } else {
        terminal = 'Terminal 2 (Int\'l)';
      }
    } else if (['CXB', 'CGP', 'ZYL', 'SPD', 'JSR', 'BZL', 'RJH'].includes(code)) {
      terminal = params.isDomestic ? 'Domestic Terminal' : 'Main Passenger Terminal';
    } else if (code === 'DXB') {
      terminal = ['EK', 'FZ'].includes(carrier)
        ? 'Terminal 3 (Concourse A-C)'
        : ['G9', '6E', 'SG', 'PK'].includes(carrier)
          ? 'Terminal 2'
          : 'Terminal 1 (Concourse D)';
    } else if (code === 'SIN') {
      terminal = carrier === 'SQ' ? 'Terminal 3' : ['BG', 'BS', 'MH', 'TG'].includes(carrier) ? 'Terminal 2' : 'Terminal 1';
    } else if (code === 'KUL') {
      terminal = ['AK', 'OD', 'FD', 'Z2', 'D7'].includes(carrier) ? 'Terminal 2 (KLIA2)' : 'Terminal 1 (KLIA)';
    } else if (code === 'DOH') {
      terminal = params.isTransitStop ? 'Main Terminal (Transfer Concourse)' : 'Main Terminal';
    } else if (code === 'AUH') {
      terminal = 'Terminal A';
    } else if (code === 'JED') {
      terminal = ['SV', 'BG', 'QR', 'EK', 'EY', 'TK'].includes(carrier) ? 'Terminal 1' : 'North Terminal';
    } else if (code === 'RUH') {
      terminal = ['SV', 'XY'].includes(carrier) ? 'Terminal 3' : 'Terminal 1';
    } else if (code === 'KWI') {
      terminal = carrier === 'J9' ? 'Terminal 5' : carrier === 'KU' ? 'Terminal 4' : 'Terminal 1';
    } else if (code === 'LHR') {
      terminal = carrier === 'BA' ? 'Terminal 5' : ['BG', 'EK', 'QR', 'MH'].includes(carrier) ? 'Terminal 4' : ['SQ', 'AI', 'TK', 'LH', 'UA', 'AC'].includes(carrier) ? 'Terminal 2' : 'Terminal 3';
    } else if (code === 'JFK') {
      terminal = ['EK', 'SQ', 'KL', 'AF', 'KE'].includes(carrier) ? 'Terminal 4' : ['QR', 'BA', 'AA', 'CX', 'JL'].includes(carrier) ? 'Terminal 8' : 'Terminal 1';
    } else if (code === 'BOM' || code === 'CCU') {
      terminal = params.isDomestic ? 'Terminal 1 (Dom)' : 'Terminal 2 (Int\'l)';
    } else if (code === 'DEL') {
      terminal = 'Terminal 3 (Int\'l)';
    } else if (code === 'IST') {
      terminal = 'Main Int\'l Terminal';
    } else if (code === 'BKK' || code === 'BAH' || code === 'MCT' || code === 'SHJ' || code === 'DMM' || code === 'MED') {
      terminal = 'Main Terminal';
    } else if (code === 'CMB' || code === 'FRA' || code === 'NRT' || code === 'ICN' || code === 'HKG' || code === 'CAN') {
      terminal = 'Terminal 1';
    } else {
      terminal = params.isTransitStop ? 'Transit Terminal' : 'Main Terminal';
    }
  }

  if (liveGate && !terminal.toLowerCase().includes('gate')) {
    terminal = `${terminal} (Gate ${liveGate})`;
  }

  const airportMeta = findAirportByCode(code);
  const road =
    AIRPORT_ROAD_DIRECTORY[code] ||
    (airportMeta?.city ? `${airportMeta.city} Airport Approach Rd` : `${code} Airport Approach Rd`);

  return {
    terminal,
    road,
    label: `${terminal} · ${road}`,
  };
}

export const AIRPORT_COORDINATES: Record<string, [number, number]> = {
  // Bangladesh
  DAC: [23.8433, 90.3978],
  CGP: [22.2496, 91.8133],
  CXB: [21.4522, 91.9639],
  ZYL: [24.9632, 91.8668],
  JSR: [23.1838, 89.1608],
  RJH: [24.4372, 88.6165],
  SPD: [25.7592, 88.9089],
  BZL: [22.8010, 90.3012],
  // Middle East
  DXB: [25.2532, 55.3657],
  AUH: [24.4330, 54.6511],
  SHJ: [25.3286, 55.5172],
  DOH: [25.2731, 51.6081],
  JED: [21.6796, 39.1565],
  RUH: [24.9576, 46.6988],
  DMM: [26.4712, 49.7979],
  MED: [24.5534, 39.7051],
  MCT: [23.5933, 58.2844],
  SLL: [17.0387, 54.0913],
  KWI: [29.2266, 47.9689],
  BAH: [26.2708, 50.6336],
  AMM: [31.7226, 35.9932],
  BEY: [33.8209, 35.4884],
  IKA: [35.4161, 51.1522],
  BGW: [33.2625, 44.2346],
  TLV: [32.0114, 34.8867],
  DAM: [33.4115, 36.5156],
  // South Asia
  CCU: [22.6547, 88.4467],
  DEL: [28.5562, 77.1000],
  BOM: [19.0896, 72.8656],
  MAA: [12.9941, 80.1709],
  BLR: [13.1986, 77.7066],
  HYD: [17.2403, 78.4294],
  CMB: [7.1808, 79.8841],
  MLE: [4.1918, 73.5291],
  KTM: [27.6966, 85.3591],
  KHI: [24.9065, 67.1608],
  LHE: [31.5216, 74.4036],
  ISB: [33.5490, 72.8256],
  PBH: [27.4032, 89.4246],
  KBL: [34.5659, 69.2123],
  // Asia Pacific
  SIN: [1.3644, 103.9915],
  KUL: [2.7456, 101.7099],
  PEN: [5.2971, 100.2769],
  BKK: [13.6900, 100.7501],
  DMK: [13.9126, 100.6067],
  HKT: [8.1132, 98.3169],
  CAN: [23.3924, 113.2988],
  PEK: [40.0799, 116.6031],
  PKX: [39.5098, 116.4105],
  PVG: [31.1443, 121.8083],
  KMG: [25.1019, 102.9292],
  TFU: [30.3125, 104.4413],
  SZX: [22.6393, 113.8107],
  HKG: [22.3080, 113.9185],
  MFM: [22.1496, 113.5915],
  NRT: [35.7720, 140.3929],
  HND: [35.5494, 139.7798],
  KIX: [34.4347, 135.2442],
  ICN: [37.4602, 126.4407],
  GMP: [37.5583, 126.7906],
  TPE: [25.0797, 121.2342],
  SGN: [10.8188, 106.6519],
  HAN: [21.2212, 105.8072],
  MNL: [14.5086, 121.0194],
  CEB: [10.3075, 123.9794],
  CGK: [-6.1256, 106.6558],
  DPS: [-8.7482, 115.1672],
  BWN: [4.9442, 114.9283],
  PNH: [11.5466, 104.8441],
  VTE: [17.9883, 102.5633],
  RGN: [16.9073, 96.1332],
  ALA: [43.3521, 77.0405],
  NQZ: [51.0222, 71.4669],
  TAS: [41.2579, 69.2812],
  GYD: [40.4675, 50.0467],
  SYD: [-33.9399, 151.1753],
  MEL: [-37.6690, 144.8410],
  BNE: [-27.3942, 153.1218],
  AKL: [-37.0082, 174.7850],
  // Europe
  LHR: [51.4700, -0.4543],
  LGW: [51.1537, -0.1821],
  MAN: [53.3588, -2.2727],
  IST: [41.2753, 28.7519],
  SAW: [40.8986, 29.3092],
  AYT: [36.8987, 30.8005],
  CDG: [49.0097, 2.5479],
  FRA: [50.0379, 8.5622],
  MUC: [48.3537, 11.7750],
  BER: [52.3667, 13.5033],
  HAM: [53.6304, 9.9882],
  DUS: [51.2895, 6.7668],
  CGN: [50.8659, 7.1427],
  STR: [48.6899, 9.2220],
  NUE: [49.4987, 11.0669],
  HAJ: [52.4611, 9.6851],
  BRE: [53.0475, 8.7867],
  LEJ: [51.4239, 12.2364],
  DRS: [51.1328, 13.7672],
  DTM: [51.5183, 7.6122],
  FMO: [52.1346, 7.6848],
  FKB: [48.7794, 8.0805],
  AMS: [52.3105, 4.7683],
  FCO: [41.8003, 12.2389],
  MXP: [45.6301, 8.7255],
  MAD: [40.4983, -3.5676],
  BCN: [41.2974, 2.0833],
  ZRH: [47.4647, 8.5492],
  GVA: [46.2381, 6.1089],
  VIE: [48.1103, 16.5697],
  BRU: [50.9014, 4.4844],
  LIS: [38.7742, -9.1342],
  DUB: [53.4264, -6.2499],
  HEL: [60.3172, 24.9633],
  ARN: [59.6498, 17.9238],
  CPH: [55.6180, 12.6508],
  OSL: [60.1976, 11.1004],
  WAW: [52.1657, 20.9671],
  ATH: [37.9364, 23.9445],
  PRG: [50.1008, 14.2600],
  BUD: [47.4369, 19.2556],
  OTP: [44.5711, 26.0850],
  SVO: [55.9726, 37.4146],
  TLL: [59.4133, 24.8328],
  RIX: [56.9236, 23.9711],
  VNO: [54.6341, 25.2858],
  LUX: [49.6233, 6.2044],
  MLA: [35.8575, 14.4775],
  BTS: [48.1702, 17.2127],
  LJU: [46.2237, 14.4576],
  ZAG: [45.7429, 16.0688],
  SPU: [43.5389, 16.2980],
  SOF: [42.6967, 23.4114],
  VAR: [43.2321, 27.8251],
  LCA: [34.8751, 33.6249],
  BEG: [44.8184, 20.3091],
  TIA: [41.4147, 19.7206],
  SJJ: [43.8246, 18.3315],
  TGD: [42.3594, 19.2519],
  SKP: [41.9616, 21.6214],
  RMO: [46.9277, 28.9310],
  KBP: [50.3450, 30.8947],
  TBS: [41.6692, 44.9547],
  EVN: [40.1473, 44.3959],
  KEF: [63.9850, -22.6056],
  ORY: [48.7262, 2.3652],
  NCE: [43.6584, 7.2159],
  MRS: [43.4393, 5.2214],
  TLS: [43.6291, 1.3638],
  LYS: [45.7256, 5.0811],
  LIN: [45.4451, 9.2767],
  VCE: [45.5053, 12.3519],
  NAP: [40.8860, 14.2908],
  PMI: [39.5517, 2.7388],
  AGP: [36.6749, -4.4991],
  OPO: [41.2481, -8.6814],
  KRK: [50.0777, 19.7848],
  GDN: [54.3776, 18.4662],
  GOT: [57.6628, 12.2798],
  BGO: [60.2934, 5.2181],
  SKG: [40.5197, 22.9709],
  HER: [35.3397, 25.1803],
  CLJ: [46.7852, 23.6862],
  EDI: [55.9508, -3.3615],
  BHX: [52.4539, -1.7480],
  // Americas
  JFK: [40.6413, -73.7781],
  EWR: [40.6895, -74.1745],
  IAD: [38.9531, -77.4565],
  ORD: [41.9742, -87.9073],
  LAX: [33.9416, -118.4085],
  SFO: [37.6213, -122.3790],
  MIA: [25.7959, -80.2870],
  DFW: [32.8998, -97.0403],
  ATL: [33.6407, -84.4277],
  BOS: [42.3656, -71.0096],
  YYZ: [43.6777, -79.6248],
  YVR: [49.1967, -123.1815],
  YUL: [45.4706, -73.7408],
  MEX: [19.4363, -99.0721],
  GRU: [-23.4356, -46.4731],
  EZE: [-34.8222, -58.5358],
  SCL: [-33.3930, -70.7858],
  BOG: [4.7016, -74.1469],
  LIM: [-12.0219, -77.1143],
  PTY: [9.0714, -79.3835],
  MVD: [-34.8384, -56.0308],
  ASU: [-25.2400, -57.5191],
  VVI: [-17.6448, -63.1354],
  UIO: [-0.1292, -78.3575],
  SJO: [9.9939, -84.2088],
  GUA: [14.5833, -90.5275],
  SAL: [13.4409, -89.0557],
  SAP: [15.4526, -87.9236],
  MGA: [12.1415, -86.1682],
  HAV: [22.9892, -82.4091],
  SDQ: [18.4297, -69.6689],
  KIN: [17.9357, -76.7875],
  NAS: [25.0390, -77.4662],
  POS: [10.5954, -61.3372],
  EBB: [0.0424, 32.4435],
  ABJ: [5.2614, -3.9263],
  KGL: [-1.9686, 30.1395],
  DSS: [14.6700, -17.0733],
  MRU: [-20.4302, 57.6836],
  WDH: [-22.4799, 17.4709],
  GBE: [-24.5552, 25.9182],
  MPM: [-25.9208, 32.5726],
  LAD: [-8.8584, 13.2312],
  DLA: [4.0061, 9.7195],
  // Africa
  CAI: [30.1219, 31.4056],
  ADD: [8.9779, 38.7993],
  NBO: [-1.3192, 36.9278],
  JNB: [-26.1367, 28.2411],
  CMN: [33.3675, -7.5899],
  ALG: [36.6910, 3.2154],
  ACC: [5.6052, -0.1668],
  LOS: [6.5774, 3.3212],
  DAR: [-6.8781, 39.2026],
  TUN: [36.8510, 10.2272],
  UBN: [47.6469, 106.8198],
  NAN: [-17.7554, 177.4434],
  POM: [-9.4434, 147.2200],
};

export function calculateGreatCircleDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.max(1, Math.round(R * c));
}

export function resolveFlightSegmentDistance(params: {
  origin: string;
  destination: string;
  durationMinutes?: number;
  liveDistanceKm?: number;
  liveDistanceMiles?: number;
  originCoords?: { lat: number; lon: number };
  destCoords?: { lat: number; lon: number };
}): { distanceKm: number; distanceMiles: number } {
  const kmRaw = Number(params.liveDistanceKm);
  if (Number.isFinite(kmRaw) && kmRaw > 0) {
    const distanceKm = Math.round(kmRaw);
    return { distanceKm, distanceMiles: Math.max(1, Math.round(distanceKm * 0.621371)) };
  }

  const miRaw = Number(params.liveDistanceMiles);
  if (Number.isFinite(miRaw) && miRaw > 0) {
    const distanceMiles = Math.round(miRaw);
    return { distanceKm: Math.max(1, Math.round(distanceMiles * 1.60934)), distanceMiles };
  }

  if (
    params.originCoords &&
    params.destCoords &&
    Number.isFinite(params.originCoords.lat) &&
    Number.isFinite(params.originCoords.lon) &&
    Number.isFinite(params.destCoords.lat) &&
    Number.isFinite(params.destCoords.lon)
  ) {
    const distanceKm = calculateGreatCircleDistanceKm(
      params.originCoords.lat,
      params.originCoords.lon,
      params.destCoords.lat,
      params.destCoords.lon,
    );
    return { distanceKm, distanceMiles: Math.max(1, Math.round(distanceKm * 0.621371)) };
  }

  const orig = (params.origin || '').trim().toUpperCase();
  const dest = (params.destination || '').trim().toUpperCase();
  const origPos = AIRPORT_COORDINATES[orig];
  const destPos = AIRPORT_COORDINATES[dest];

  if (origPos && destPos && orig !== dest) {
    const distanceKm = calculateGreatCircleDistanceKm(origPos[0], origPos[1], destPos[0], destPos[1]);
    return { distanceKm, distanceMiles: Math.max(1, Math.round(distanceKm * 0.621371)) };
  }

  if (orig && orig === dest) {
    return { distanceKm: 0, distanceMiles: 0 };
  }

  const mins = Math.max(25, Number(params.durationMinutes) || 120);
  const estimatedKm = Math.max(90, Math.round(Math.max(15, mins - 18) * 12.2));
  return {
    distanceKm: estimatedKm,
    distanceMiles: Math.max(55, Math.round(estimatedKm * 0.621371)),
  };
}

export function getCountryNameFromCode(countryCode?: string | null): string {
  const cc = (countryCode || '').trim().toUpperCase();
  if (!cc) return '';
  return COUNTRY_NAME_BY_CODE.get(cc) || cc;
}

export function formatFlightDistance(distanceKm?: number, compact = false): string {
  const km = Math.round(Number(distanceKm) || 0);
  if (km <= 0) return '';
  const miles = Math.max(1, Math.round(km * 0.621371));
  return compact
    ? `${km.toLocaleString('en-US')} km`
    : `${km.toLocaleString('en-US')} km (${miles.toLocaleString('en-US')} mi)`;
}

