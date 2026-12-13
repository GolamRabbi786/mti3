import { resolveAirlineCodeForBooking, findAirlineByCode } from './iataDirectory.ts';

export interface AirlineOfficialPortalEntry {
  code: string;
  name: string;
  manageBookingUrl: string;
  ticketReceiptUrl: string;
  portalNote: string;
}

export interface ResolvedAirlineOfficialLinks {
  airlineCode: string;
  airlineName: string;
  manageBookingUrl: string;
  ticketReceiptUrl: string;
  portalNote: string;
  isCustomManageUrl: boolean;
  isCustomTicketUrl: boolean;
  supportsDirectCheck: boolean;
}

const CARRIER_PORTALS: Record<string, AirlineOfficialPortalEntry> = {
  BG: {
    code: 'BG',
    name: 'Biman Bangladesh Airlines',
    manageBookingUrl: 'https://www.biman-airlines.com/manage-booking',
    ticketReceiptUrl: 'https://www.biman-airlines.com/e-ticket-receipt',
    portalNote: 'Enter your 6-character Airline PNR and Passenger Last Name on Biman’s Manage Booking portal.',
  },
  BS: {
    code: 'BS',
    name: 'US-Bangla Airlines',
    manageBookingUrl: 'https://usbair.com/manage-booking',
    ticketReceiptUrl: 'https://usbair.com/web-check-in',
    portalNote: 'Use your US-Bangla Airline PNR + Surname to view your itinerary or download e-ticket receipt.',
  },
  VQ: {
    code: 'VQ',
    name: 'NOVOAIR',
    manageBookingUrl: 'https://www.flynovoair.com/manage-booking',
    ticketReceiptUrl: 'https://www.flynovoair.com/e-ticket',
    portalNote: 'Enter NOVOAIR PNR and Last Name to verify booking status or retrieve boarding & ticket PDF.',
  },
  '2A': {
    code: '2A',
    name: 'Air Astra',
    manageBookingUrl: 'https://airastra.com/manage-booking',
    ticketReceiptUrl: 'https://airastra.com/web-check-in',
    portalNote: 'Verify Air Astra PNR and retrieve e-ticket itinerary directly from airastra.com.',
  },
  EK: {
    code: 'EK',
    name: 'Emirates',
    manageBookingUrl: 'https://www.emirates.com/english/manage-booking/',
    ticketReceiptUrl: 'https://www.emirates.com/english/manage-booking/e-ticket-receipt/',
    portalNote: 'Use Emirates 6-character Booking Reference (PNR) + Last Name to inspect itinerary and download official Emirates e-ticket PDF.',
  },
  QR: {
    code: 'QR',
    name: 'Qatar Airways',
    manageBookingUrl: 'https://www.qatarairways.com/en/manage-booking.html',
    ticketReceiptUrl: 'https://www.qatarairways.com/en/manage-booking.html#print-eticket',
    portalNote: 'Retrieve your Qatar Airways itinerary via Booking Reference or 13-digit 157- E-Ticket Number + Last Name.',
  },
  SQ: {
    code: 'SQ',
    name: 'Singapore Airlines',
    manageBookingUrl: 'https://www.singaporeair.com/en_UK/plan-and-book/manage-booking/',
    ticketReceiptUrl: 'https://www.singaporeair.com/en_UK/plan-and-book/your-booking/eticket/',
    portalNote: 'Enter SQ Booking Reference or 618- E-Ticket Number with family name.',
  },
  EY: {
    code: 'EY',
    name: 'Etihad Airways',
    manageBookingUrl: 'https://www.etihad.com/en/manage',
    ticketReceiptUrl: 'https://www.etihad.com/en/manage/check-in',
    portalNote: 'Use Etihad Booking Reference or 607- E-Ticket Number + Last Name.',
  },
  SV: {
    code: 'SV',
    name: 'Saudia (Saudi Arabian Airlines)',
    manageBookingUrl: 'https://www.saudia.com/managing-your-booking',
    ticketReceiptUrl: 'https://www.saudia.com/e-ticket',
    portalNote: 'Enter Saudia PNR or 065- Ticket Number and Last Name to print official e-ticket receipt.',
  },
  TK: {
    code: 'TK',
    name: 'Turkish Airlines',
    manageBookingUrl: 'https://www.turkishairlines.com/en-int/flights/manage-booking/',
    ticketReceiptUrl: 'https://www.turkishairlines.com/en-int/flights/manage-booking/e-ticket/',
    portalNote: 'Verify using 6-digit Turkish Airlines PNR or 235- Ticket Number + Surname.',
  },
  MH: {
    code: 'MH',
    name: 'Malaysia Airlines',
    manageBookingUrl: 'https://www.malaysiaairlines.com/my/en/plan/manage-booking.html',
    ticketReceiptUrl: 'https://www.malaysiaairlines.com/my/en/plan/manage-booking.html',
    portalNote: 'Enter MH Booking Reference (PNR) and Last Name to inspect seats and e-ticket.',
  },
  AK: {
    code: 'AK',
    name: 'AirAsia',
    manageBookingUrl: 'https://www.airasia.com/member/manage-booking/en/gb',
    ticketReceiptUrl: 'https://www.airasia.com/check-in/en/gb',
    portalNote: 'Enter AirAsia Booking Number and Departure Airport / Last Name.',
  },
  OD: {
    code: 'OD',
    name: 'Batik Air Malaysia',
    manageBookingUrl: 'https://www.batikair.com.my/manage-booking',
    ticketReceiptUrl: 'https://www.batikair.com.my/e-ticket',
    portalNote: 'Use PNR + Last Name on Batik Air Manage Booking.',
  },
  TG: {
    code: 'TG',
    name: 'Thai Airways International',
    manageBookingUrl: 'https://www.thaiairways.com/en/manage/my_booking.page',
    ticketReceiptUrl: 'https://www.thaiairways.com/en/manage/e_ticket.page',
    portalNote: 'Enter TG Reservation Code (PNR) + Last Name.',
  },
  UL: {
    code: 'UL',
    name: 'SriLankan Airlines',
    manageBookingUrl: 'https://www.srilankan.com/en_uk/PlanAndBook/manage-your-booking',
    ticketReceiptUrl: 'https://www.srilankan.com/en_uk/PlanAndBook/view-eticket',
    portalNote: 'Use UL Booking Reference or 603- E-Ticket Number + Last Name.',
  },
  AI: {
    code: 'AI',
    name: 'Air India',
    manageBookingUrl: 'https://www.airindia.com/in/en/manage/manage-booking.html',
    ticketReceiptUrl: 'https://www.airindia.com/in/en/manage/e-ticket-receipt.html',
    portalNote: 'Enter Air India PNR or 098- Ticket Number + Last Name.',
  },
  '6E': {
    code: '6E',
    name: 'IndiGo',
    manageBookingUrl: 'https://www.goindigo.in/edit-booking.html',
    ticketReceiptUrl: 'https://www.goindigo.in/print-itinerary.html',
    portalNote: 'Enter 6-character IndiGo PNR + Email/Last Name to view & print itinerary PDF.',
  },
  SG: {
    code: 'SG',
    name: 'SpiceJet',
    manageBookingUrl: 'https://www.spicejet.com/manage-booking',
    ticketReceiptUrl: 'https://www.spicejet.com/view-itinerary',
    portalNote: 'Enter SpiceJet PNR + Last Name/Email.',
  },
  GF: {
    code: 'GF',
    name: 'Gulf Air',
    manageBookingUrl: 'https://www.gulfair.com/manage-my-booking',
    ticketReceiptUrl: 'https://www.gulfair.com/manage-my-booking',
    portalNote: 'Enter Gulf Air PNR + Last Name.',
  },
  WY: {
    code: 'WY',
    name: 'Oman Air',
    manageBookingUrl: 'https://www.omanair.com/en/manage-bookings',
    ticketReceiptUrl: 'https://www.omanair.com/en/manage-bookings',
    portalNote: 'Enter Oman Air Booking Reference + Surname.',
  },
  KU: {
    code: 'KU',
    name: 'Kuwait Airways',
    manageBookingUrl: 'https://www.kuwaitairways.com/en/manage-booking',
    ticketReceiptUrl: 'https://www.kuwaitairways.com/en/e-ticket',
    portalNote: 'Enter Kuwait Airways PNR + Last Name.',
  },
  J9: {
    code: 'J9',
    name: 'Jazeera Airways',
    manageBookingUrl: 'https://www.jazeeraairways.com/en/manage-booking',
    ticketReceiptUrl: 'https://www.jazeeraairways.com/en/manage-booking',
    portalNote: 'Enter Jazeera PNR + Last Name.',
  },
  FZ: {
    code: 'FZ',
    name: 'flydubai',
    manageBookingUrl: 'https://www.flydubai.com/en/manage/manage-booking',
    ticketReceiptUrl: 'https://www.flydubai.com/en/manage/manage-booking',
    portalNote: 'Enter flydubai Booking Reference + Last Name.',
  },
  G9: {
    code: 'G9',
    name: 'Air Arabia',
    manageBookingUrl: 'https://www.airarabia.com/en/manage-booking',
    ticketReceiptUrl: 'https://www.airarabia.com/en/check-in',
    portalNote: 'Use Air Arabia Reservation Number + Contact Email/Last Name.',
  },
  XY: {
    code: 'XY',
    name: 'flynas',
    manageBookingUrl: 'https://www.flynas.com/en/manage-my-booking',
    ticketReceiptUrl: 'https://www.flynas.com/en/manage-my-booking',
    portalNote: 'Enter flynas PNR + Last Name.',
  },
  CX: {
    code: 'CX',
    name: 'Cathay Pacific',
    manageBookingUrl: 'https://www.cathaypacific.com/cx/en_US/manage-booking/manage-booking.html',
    ticketReceiptUrl: 'https://www.cathaypacific.com/cx/en_US/manage-booking/e-ticket-receipt.html',
    portalNote: 'Enter Cathay Pacific Booking Reference or 160- E-Ticket Number + Family Name.',
  },
  BR: {
    code: 'BR',
    name: 'EVA Air',
    manageBookingUrl: 'https://www.evaair.com/en-global/managing-your-trip/manage-your-trip/',
    ticketReceiptUrl: 'https://www.evaair.com/en-global/managing-your-trip/e-ticket-receipt/',
    portalNote: 'Enter EVA Air Booking Reference or 695- Ticket Number + Name.',
  },
  CI: {
    code: 'CI',
    name: 'China Airlines',
    manageBookingUrl: 'https://www.china-airlines.com/us/en/booking/manage-booking',
    ticketReceiptUrl: 'https://www.china-airlines.com/us/en/booking/e-ticket',
    portalNote: 'Enter China Airlines PNR or 297- Ticket Number + Last Name.',
  },
  CZ: {
    code: 'CZ',
    name: 'China Southern Airlines',
    manageBookingUrl: 'https://www.csair.com/en/tourguide/booking_service/manage_booking/',
    ticketReceiptUrl: 'https://www.csair.com/en/tourguide/booking_service/e_ticket_verification/',
    portalNote: 'Verify using 784- Ticket Number or China Southern PNR + Passenger Name.',
  },
  MU: {
    code: 'MU',
    name: 'China Eastern Airlines',
    manageBookingUrl: 'https://www.ceair.com/global/en_USD/manage-booking.html',
    ticketReceiptUrl: 'https://www.ceair.com/global/en_USD/ticket-verification.html',
    portalNote: 'Use 781- Ticket Number or PNR on China Eastern ticket verification.',
  },
  CA: {
    code: 'CA',
    name: 'Air China',
    manageBookingUrl: 'https://www.airchina.us/US/GB/booking/manage-my-booking/',
    ticketReceiptUrl: 'https://www.airchina.us/US/GB/booking/ticket-verification/',
    portalNote: 'Verify using 999- Ticket Number or PNR + Passenger Name.',
  },
  NH: {
    code: 'NH',
    name: 'ANA (All Nippon Airways)',
    manageBookingUrl: 'https://www.ana.co.jp/en/jp/international/manage-reservation/',
    ticketReceiptUrl: 'https://www.ana.co.jp/en/jp/international/manage-reservation/receipt/',
    portalNote: 'Use ANA PNR or 205- E-Ticket Number + Passenger Name.',
  },
  JL: {
    code: 'JL',
    name: 'Japan Airlines',
    manageBookingUrl: 'https://www.jal.co.jp/jp/en/inter/booking/manage/',
    ticketReceiptUrl: 'https://www.jal.co.jp/jp/en/inter/booking/receipt/',
    portalNote: 'Enter JAL Booking Reference or 131- E-Ticket Number + Name.',
  },
  KE: {
    code: 'KE',
    name: 'Korean Air',
    manageBookingUrl: 'https://www.koreanair.com/my-trips',
    ticketReceiptUrl: 'https://www.koreanair.com/my-trips/e-ticket',
    portalNote: 'Enter Korean Air Booking Reference or 180- Ticket Number + Name.',
  },
  OZ: {
    code: 'OZ',
    name: 'Asiana Airlines',
    manageBookingUrl: 'https://flyasiana.com/C/US/EN/contents/reservation-lookup',
    ticketReceiptUrl: 'https://flyasiana.com/C/US/EN/contents/eticket-receipt',
    portalNote: 'Use Asiana Reservation Number or 988- Ticket Number.',
  },
  BA: {
    code: 'BA',
    name: 'British Airways',
    manageBookingUrl: 'https://www.britishairways.com/travel/managebooking/public/en_gb',
    ticketReceiptUrl: 'https://www.britishairways.com/travel/managebooking/public/en_gb',
    portalNote: 'Enter BA Booking Reference (PNR) + Last Name to print official BA e-ticket receipt.',
  },
  LH: {
    code: 'LH',
    name: 'Lufthansa',
    manageBookingUrl: 'https://www.lufthansa.com/xx/en/my-bookings',
    ticketReceiptUrl: 'https://www.lufthansa.com/xx/en/passenger-receipt',
    portalNote: 'Enter Lufthansa Booking Code (PNR) or 220- Ticket Number + Last Name.',
  },
  AF: {
    code: 'AF',
    name: 'Air France',
    manageBookingUrl: 'https://wwws.airfrance.us/trip',
    ticketReceiptUrl: 'https://wwws.airfrance.us/trip/receipt',
    portalNote: 'Use Air France Booking Reference or 057- Ticket Number + Last Name.',
  },
  KL: {
    code: 'KL',
    name: 'KLM Royal Dutch Airlines',
    manageBookingUrl: 'https://www.klm.com/trip',
    ticketReceiptUrl: 'https://www.klm.com/trip/receipt',
    portalNote: 'Enter KLM Booking Code or 074- Ticket Number + Last Name.',
  },
  LX: {
    code: 'LX',
    name: 'SWISS International Air Lines',
    manageBookingUrl: 'https://www.swiss.com/xx/en/book-and-manage/manage-booking',
    ticketReceiptUrl: 'https://www.swiss.com/xx/en/book-and-manage/passenger-receipt',
    portalNote: 'Enter SWISS PNR or 724- E-Ticket Number + Last Name.',
  },
  OS: {
    code: 'OS',
    name: 'Austrian Airlines',
    manageBookingUrl: 'https://www.austrian.com/xx/en/my-bookings',
    ticketReceiptUrl: 'https://www.austrian.com/xx/en/passenger-receipt',
    portalNote: 'Enter Austrian Booking Code or 257- Ticket Number + Last Name.',
  },
  IB: {
    code: 'IB',
    name: 'Iberia',
    manageBookingUrl: 'https://www.iberia.com/us/manage-my-booking/',
    ticketReceiptUrl: 'https://www.iberia.com/us/manage-my-booking/',
    portalNote: 'Enter Iberia Booking Code + Surname.',
  },
  AY: {
    code: 'AY',
    name: 'Finnair',
    manageBookingUrl: 'https://www.finnair.com/en/manage',
    ticketReceiptUrl: 'https://www.finnair.com/en/e-ticket-receipt',
    portalNote: 'Use Finnair Booking Reference or 105- E-Ticket Number + Family Name.',
  },
  VS: {
    code: 'VS',
    name: 'Virgin Atlantic',
    manageBookingUrl: 'https://www.virginatlantic.com/mybooking',
    ticketReceiptUrl: 'https://www.virginatlantic.com/mybooking',
    portalNote: 'Enter Virgin Atlantic Booking Ref or 932- Ticket Number + Name.',
  },
  AA: {
    code: 'AA',
    name: 'American Airlines',
    manageBookingUrl: 'https://www.aa.com/reservation/view/find-your-trip',
    ticketReceiptUrl: 'https://www.aa.com/i18n/customer-service/contact-american/receipts-and-refunds.jsp',
    portalNote: 'Enter AA Record Locator (PNR) or 001- Ticket Number + Last Name.',
  },
  DL: {
    code: 'DL',
    name: 'Delta Air Lines',
    manageBookingUrl: 'https://www.delta.com/mytrips/',
    ticketReceiptUrl: 'https://www.delta.com/receipts/',
    portalNote: 'Enter Delta Confirmation # (PNR) or 006- Ticket Number + Passenger Name.',
  },
  UA: {
    code: 'UA',
    name: 'United Airlines',
    manageBookingUrl: 'https://www.united.com/en/us/manageres/mytrips',
    ticketReceiptUrl: 'https://www.united.com/en/us/fly/travel/trip-planning/receipts.html',
    portalNote: 'Use United Confirmation # or 016- E-Ticket Number + Last Name.',
  },
  AC: {
    code: 'AC',
    name: 'Air Canada',
    manageBookingUrl: 'https://www.aircanada.com/home/ca/en/aco/trips',
    ticketReceiptUrl: 'https://www.aircanada.com/ca/en/aco/home/fly/customer-support/itinerary-receipt.html',
    portalNote: 'Enter Air Canada Booking Reference or 014- Ticket Number + Last Name.',
  },
  QF: {
    code: 'QF',
    name: 'Qantas',
    manageBookingUrl: 'https://www.qantas.com/au/en/manage-booking.html',
    ticketReceiptUrl: 'https://www.qantas.com/au/en/manage-booking.html',
    portalNote: 'Enter Qantas Booking Reference + Last Name.',
  },
  ET: {
    code: 'ET',
    name: 'Ethiopian Airlines',
    manageBookingUrl: 'https://www.ethiopianairlines.com/en/book/booking/manage-booking',
    ticketReceiptUrl: 'https://www.ethiopianairlines.com/en/book/booking/manage-booking',
    portalNote: 'Enter Ethiopian Booking Reference + Last Name.',
  },
  MS: {
    code: 'MS',
    name: 'EgyptAir',
    manageBookingUrl: 'https://www.egyptair.com/en/Book/Pages/manage-my-booking.aspx',
    ticketReceiptUrl: 'https://www.egyptair.com/en/Book/Pages/manage-my-booking.aspx',
    portalNote: 'Enter EgyptAir PNR + Last Name.',
  },
  RJ: {
    code: 'RJ',
    name: 'Royal Jordanian',
    manageBookingUrl: 'https://www.rj.com/en/plan-and-book/manage-booking',
    ticketReceiptUrl: 'https://www.rj.com/en/plan-and-book/manage-booking',
    portalNote: 'Enter Royal Jordanian PNR + Last Name.',
  },
  PK: {
    code: 'PK',
    name: 'Pakistan International Airlines',
    manageBookingUrl: 'https://www.piac.com.pk/manage-booking',
    ticketReceiptUrl: 'https://www.piac.com.pk/e-ticket-verification',
    portalNote: 'Use PIA PNR or 214- Ticket Number + Surname.',
  },
  HY: {
    code: 'HY',
    name: 'Uzbekistan Airways',
    manageBookingUrl: 'https://www.uzairways.com/en/manage-my-booking',
    ticketReceiptUrl: 'https://www.uzairways.com/en/check-ticket',
    portalNote: 'Enter HY PNR or Ticket Number + Last Name.',
  },
  KC: {
    code: 'KC',
    name: 'Air Astana',
    manageBookingUrl: 'https://airastana.com/global-en/My-Booking',
    ticketReceiptUrl: 'https://airastana.com/global-en/My-Booking',
    portalNote: 'Enter Air Astana Booking Reference + Surname.',
  },
  PC: {
    code: 'PC',
    name: 'Pegasus Airlines',
    manageBookingUrl: 'https://www.flypgs.com/en/manage-my-booking',
    ticketReceiptUrl: 'https://www.flypgs.com/en/manage-my-booking',
    portalNote: 'Enter Pegasus PNR + Surname.',
  },
};

export function sanitizeExternalHttpUrl(raw?: string): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) {
    return value.slice(0, 500);
  }
  return '';
}

export function resolveAirlineOfficialLinks(input: {
  airlineCode?: string;
  airlineName?: string;
  title?: string;
  subtitle?: string;
  provider?: string;
  itineraryMeta?: string;
  airlineManageUrl?: string;
  airlineTicketUrl?: string;
  reservationPnr?: string;
  airlinePnr?: string;
  ticketNumber?: string;
}): ResolvedAirlineOfficialLinks {
  let metaCarrierCode = '';
  let metaCarrierName = '';
  if (input.itineraryMeta) {
    try {
      const parsed = JSON.parse(input.itineraryMeta) as {
        airlineCode?: string;
        airline?: string;
        flightNumber?: string;
        segments?: Array<{ airlineCode?: string; airline?: string; flightNumber?: string }>;
      };
      metaCarrierCode = parsed.airlineCode || parsed.segments?.[0]?.airlineCode || '';
      metaCarrierName = parsed.airline || parsed.segments?.[0]?.airline || '';
    } catch {
      // Ignore invalid JSON metadata
    }
  }

  const resolvedCode = resolveAirlineCodeForBooking({
    airlineCode: input.airlineCode || metaCarrierCode,
    airlineName: input.airlineName || metaCarrierName,
    title: input.title,
    subtitle: input.subtitle,
    provider: input.provider,
  });

  const portal = CARRIER_PORTALS[resolvedCode];
  const iataEntry = findAirlineByCode(resolvedCode);
  const resolvedName =
    portal?.name || iataEntry?.name || input.airlineName || metaCarrierName || 'Airline Carrier';

  const customManage = sanitizeExternalHttpUrl(input.airlineManageUrl);
  const customTicket = sanitizeExternalHttpUrl(input.airlineTicketUrl);

  // Generic GDS / CheckMyTrip fallback for carriers not in direct-link map
  const fallbackPnr = (input.airlinePnr || input.reservationPnr || '').trim();
  const gdsCheckUrl = fallbackPnr
    ? `https://www.checkmytrip.com/?pnr=${encodeURIComponent(fallbackPnr)}`
    : 'https://www.checkmytrip.com/';

  return {
    airlineCode: resolvedCode,
    airlineName: resolvedName,
    manageBookingUrl: customManage || portal?.manageBookingUrl || gdsCheckUrl,
    ticketReceiptUrl: customTicket || portal?.ticketReceiptUrl || portal?.manageBookingUrl || gdsCheckUrl,
    portalNote:
      portal?.portalNote ||
      `Use your Airline PNR or E-Ticket Number with passenger last name on ${resolvedName} / GDS verification portal.`,
    isCustomManageUrl: Boolean(customManage),
    isCustomTicketUrl: Boolean(customTicket),
    supportsDirectCheck: Boolean(customManage || customTicket || portal),
  };
}
