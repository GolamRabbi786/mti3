export type UserRole = 'customer' | 'agent' | 'staff' | 'manager' | 'admin';
export type AgentApprovalStatus = 'none' | 'pending' | 'approved' | 'rejected';
export type AccountStatus = 'active' | 'suspended';
export type LoyaltyTier = 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
export type BookingType = 'flight' | 'hotel' | 'package' | 'tour' | 'giftcard';
export type BookingStatus = 'pending' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled';
export type PaymentStatus = 'unpaid' | 'paid' | 'refunded';
export type PaymentVerificationStatus = 'none' | 'processing' | 'confirmed' | 'rejected';
export type TicketServiceType = 'none' | 'void' | 'refund' | 'reissue';
export type TicketServiceStatus =
  | 'none'
  | 'requested'
  | 'processing'
  | 'approved'
  | 'completed'
  | 'rejected';
export type CurrencyCode = string;
export type PackageCategory =
  | 'flight_bundle'
  | 'hotel_stay'
  | 'corporate_retreat'
  | 'visa_concierge'
  | 'tour_attraction'
  | 'tour_adventure'
  | 'tour_dayout'
  | 'honeymoon';

export type CustomProfileTheme = 'aurora' | 'sunset' | 'emerald' | 'ocean' | 'royal';

export interface CustomProfileField {
  label: string;
  value: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  whatsapp?: string;
  company?: string;
  profession?: string;
  role: UserRole;
  accountStatus: AccountStatus;
  avatarUrl?: string;
  avatarBadge?: string;
  profileTheme?: CustomProfileTheme;
  firstName?: string;
  lastName?: string;
  dob?: string;
  nid?: string;
  gender?: string;
  maritalStatus?: string;
  bloodGroup?: string;
  presentAddress?: string;
  permanentAddress?: string;
  passportNumber?: string;
  passportExpiry?: string;
  passportCountry?: string;
  emergencyContact?: string;
  nationality?: string;
  religion?: string;
  preferredLanguage?: string;
  homeAirport?: string;
  seatPreference?: string;
  mealPreference?: string;
  frequentFlyer?: string;
  bio?: string;
  loyaltyPoints?: number;
  loyaltyTier?: LoyaltyTier;
  walletBalance?: number;
  lastWalletTxId?: string;
  agentStatus?: AgentApprovalStatus;
  agencyName?: string;
  tradeLicenseNumber?: string;
  civilAviationLicense?: string;
  atabNumber?: string;
  iataCode?: string;
  tinNumber?: string;
  businessAddress?: string;
  businessCity?: string;
  ownerName?: string;
  agentAppliedAt?: string;
  agentReviewedAt?: string;
  agentReviewNote?: string;
  agentCommissionPercent?: number;
  roleLockedByAdmin?: boolean;
  createdAt: string | number;
  updatedAt: string | number;
}

export interface AgentApplicationInput {
  agencyName: string;
  tradeLicenseNumber: string;
  ownerName: string;
  phone: string;
  whatsapp?: string;
  businessAddress: string;
  businessCity: string;
  civilAviationLicense?: string;
  atabNumber?: string;
  iataCode?: string;
  tinNumber?: string;
}

export interface SavedTraveler {
  id: string;
  userId: string;
  profileLabel?: string;
  profileCategory?: string;
  title: 'MR.' | 'MS.' | 'MRS.' | 'MSTR.' | 'MISS';
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  dob?: string;
  gender?: string;
  nid?: string;
  nationality: string;
  passportNumber?: string;
  passportExpiry?: string;
  passportCountry?: string;
  frequentFlyer?: string;
  seatPreference?: string;
  mealPreference?: string;
  homeAirport?: string;
  company?: string;
  notes?: string;
  colorTheme?: CustomProfileTheme;
  isDefault?: boolean;
  customFields?: CustomProfileField[];
  createdAt: string | number;
  updatedAt: string | number;
}

export interface SavedItem {
  id: string;
  userId: string;
  itemType: 'flight' | 'hotel' | 'tour';
  title: string;
  subtitle?: string;
  price: number;
  currency: string;
  imageUrl?: string;
  createdAt: string | number;
}

export interface BookingPassenger {
  title: 'MR.' | 'MS.' | 'MRS.' | 'MSTR.' | 'MISS';
  paxType: 'ADULT' | 'CHILD' | 'INFANT';
  firstName: string;
  lastName: string;
  dob?: string;
  gender?: string;
  nationality?: string;
  passportNumber?: string;
  passportExpiry?: string;
  passportCountry?: string;
  frequentFlyer?: string;
  mealPreference?: string;
  seatPreference?: string;
  ticketNumber?: string;
}

export interface Booking {
  id: string;
  bookingRef: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  bookingType: BookingType;
  title: string;
  subtitle?: string;
  origin?: string;
  destination: string;
  checkInDate: string;
  checkOutDate?: string;
  travelersCount: number;
  passengers?: BookingPassenger[];
  baseAmount: number;
  markupAmount: number;
  taxAmount: number;
  discountAmount?: number;
  totalAmount: number;
  currency: string;
  provider: string;
  externalRef?: string;
  reservationPnr?: string;
  airlinePnr?: string;
  ticketNumber?: string;
  airlineManageUrl?: string;
  airlineTicketUrl?: string;
  ticketDeliveryStatus?: 'pending' | 'issued' | 'delivered';
  ticketDeliveredAt?: string;
  ticketServiceType?: TicketServiceType;
  ticketServiceStatus?: TicketServiceStatus;
  ticketServiceReason?: string;
  ticketServiceReissueDate?: string;
  ticketServiceReissueReturnDate?: string;
  ticketServiceFee?: number;
  ticketServiceDeskNote?: string;
  ticketServiceRequestedAt?: string;
  ticketServiceUpdatedAt?: string;
  promoCode?: string;
  paymentMethod?: string;
  paymentTrxId?: string;
  paymentSlipDataUrl?: string;
  paymentSlipName?: string;
  paymentVerificationStatus?: PaymentVerificationStatus;
  paymentSubmittedAt?: string;
  paymentVerifiedAt?: string;
  paymentVerifiedByUid?: string;
  paymentVerifiedByEmail?: string;
  paymentVerificationNote?: string;
  walletTxId?: string;
  addonsSummary?: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  notes?: string;
  itineraryMeta?: string;
  createdAt: string | number;
  updatedAt: string | number;
}

export type WalletTransactionType =
  | 'deposit'
  | 'booking_payment'
  | 'refund_credit'
  | 'admin_adjustment';

export type WalletTransactionStatus = 'pending' | 'completed' | 'rejected';

export interface WalletTransaction {
  id: string;
  userId: string;
  userEmail: string;
  userName?: string;
  type: WalletTransactionType;
  status: WalletTransactionStatus;
  amount: number;
  currency: string;
  displayCurrency?: string;
  displayAmount?: number;
  balanceBefore: number;
  balanceAfter: number;
  paymentMethod?: string;
  paymentRef?: string;
  paymentTrxId?: string;
  paymentSlipDataUrl?: string;
  paymentSlipName?: string;
  reviewedByUid?: string;
  reviewedByEmail?: string;
  reviewedAt?: string;
  reviewNote?: string;
  bookingId?: string;
  bookingRef?: string;
  note?: string;
  actorUid?: string;
  actorEmail?: string;
  createdAt: string | number;
  updatedAt: string | number;
}

export interface StaffInvite {
  id: string;
  email: string;
  displayName: string;
  role: 'staff' | 'manager';
  department?: string;
  active: boolean;
  createdBy: string;
  createdAt: string | number;
  updatedAt: string | number;
}

export interface TravelPackage {
  id: string;
  code: string;
  title: string;
  category: PackageCategory;
  origin?: string;
  destination: string;
  durationDays: number;
  basePrice: number;
  currency: string;
  availableSlots: number;
  featured: boolean;
  active: boolean;
  imageUrl?: string;
  description?: string;
  inclusions?: string;
  exclusions?: string;
  timingInfo?: string;
  createdBy: string;
  createdAt: string | number;
  updatedAt: string | number;
}

export interface Promotion {
  id: string;
  code: string;
  title: string;
  subtitle?: string;
  badgeText?: string;
  imageUrl?: string;
  category: 'flight' | 'hotel' | 'tour' | 'visa' | 'other';
  section: 'hot_deal' | 'special_offer';
  discountType: 'percent' | 'flat';
  discountValue: number;
  minSpend?: number;
  maxDiscount?: number;
  validUntil?: string;
  terms?: string;
  secret?: boolean;
  active: boolean;
  createdBy: string;
  createdAt: string | number;
  updatedAt: string | number;
}

export interface VisaCountry {
  id: string;
  countryCode: string;
  countryName: string;
  visaType: string;
  processingTime: string;
  processingFee: number;
  currency: string;
  requirementsSummary?: string;
  importantNotes?: string;
  active: boolean;
  updatedBy: string;
  createdAt: string | number;
  updatedAt: string | number;
}

export interface Inquiry {
  id: string;
  userId: string;
  inquiryType: 'visa_assistance' | 'tour_consultation' | 'custom_tour' | 'support_chat';
  name: string;
  email: string;
  phone?: string;
  countryOrDestination?: string;
  preferredDate?: string;
  message?: string;
  status: 'new' | 'contacted' | 'in_progress' | 'resolved';
  adminNotes?: string;
  createdAt: string | number;
  updatedAt: string | number;
}

export interface Review {
  id: string;
  userId: string;
  authorName: string;
  targetType: 'hotel' | 'tour' | 'flight';
  targetTitle: string;
  rating: number;
  comment: string;
  status: 'published' | 'hidden';
  createdAt: string | number;
  updatedAt: string | number;
}

export type ManualPaymentGatewayType = 'bank' | 'mfs' | 'card' | 'other';
export type ManualPaymentGatewayAudience = 'all' | 'customer' | 'agent';
export type ManualPaymentGatewayTheme =
  | 'navy'
  | 'emerald'
  | 'rose'
  | 'amber'
  | 'violet'
  | 'cyan'
  | 'indigo';

export interface ManualPaymentGateway {
  id: string;
  label: string;
  type: ManualPaymentGatewayType;
  providerName: string;
  accountName: string;
  accountNumber: string;
  branch?: string;
  routingNumber?: string;
  swiftCode?: string;
  instructions?: string;
  badge?: string;
  theme: ManualPaymentGatewayTheme;
  audience: ManualPaymentGatewayAudience;
  requireTrxId: boolean;
  requireSlip: boolean;
  active: boolean;
  displayOrder: number;
  logoBrand?: string;
}

export interface BusinessSettings {
  id: string;
  companyName: string;
  brandShortName?: string;
  supportEmail: string;
  supportPhone?: string;
  whatsappNumber?: string;
  bankAccountInfo?: string;
  officeAddress1?: string;
  officeAddress2?: string;
  officeAddress3?: string;
  heroHeadline?: string;
  heroSubtitle?: string;
  storyTag?: string;
  storyTitle?: string;
  storySubtitle?: string;
  enableFlights?: boolean;
  enableMultiCityFlights?: boolean;
  multiCityMaxLegs?: number;
  enableGdsClassMatrix?: boolean;
  gdsDefaultSortOrder?: 'lowest_first' | 'cabin_order';
  enableHotels?: boolean;
  enableTours?: boolean;
  enableVisa?: boolean;
  enableGiftCards?: boolean;
  enabledPaymentMethods?: string[];
  enabledCardNetworks?: string[];
  paymentGatewayNote?: string;
  manualPaymentGateways?: ManualPaymentGateway[];
  defaultCurrency: string;
  exchangeRateBdt?: number;
  flightMarkupPercent: number;
  hotelMarkupPercent: number;
  serviceFeeFlat: number;
  taxPercent: number;
  enableAgentProgram?: boolean;
  agentDiscountPercent?: number;
  announcementBanner?: string;
  maintenanceMode: boolean;
  allowNewRegistrations: boolean;
  apiRoutingMode?: ApiRoutingMode;
  apiAutoFailover?: boolean;
  apiPreferProvider?: ApiPreferProvider;
  apiSlotOverrides?: string[];
  updatedBy: string;
  updatedAt: string | number;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string | number;
}

export interface AirportLocation {
  code: string;
  name: string;
  city: string;
  country: string;
  countryCode?: string;
  icao?: string;
  type?: string;
  regionCode?: string;
  lat?: number;
  lon?: number;
  elevationFt?: number;
  scheduledService?: boolean;
  source?: 'apihiver' | 'duffel' | 'local';
}

export interface ApiHiverAirportSummary {
  iata: string;
  icao?: string;
  name: string;
  type?: string;
  city: string;
  countryCode: string;
  country: string;
  regionCode?: string;
  lat?: number;
  lon?: number;
  elevationFt?: number;
  scheduledService?: boolean;
  website?: string;
  wikipedia?: string;
}

export interface ApiHiverAirlineSummary {
  iata: string;
  icao?: string;
  name: string;
  alias?: string;
  callsign?: string;
  country?: string;
  active: boolean;
}

export type GdsChannelKey = 'sabre' | 'ndc' | 'gds';

export interface FlightChannelFare {
  channelKey: GdsChannelKey;
  channelLabel: string;
  shortLabel: string;
  protocol: string;
  rbd: string;
  cabinCode: 'ECO' | 'PEC' | 'BUS' | 'FST';
  cabinName: string;
  fareBasis: string;
  baseFare: number;
  taxFare: number;
  channelFeeOrDiscount: number;
  totalPrice: number;
  savingsText: string;
  ticketingMode: string;
  baggageAllowance: string;
  carryOn: string;
  seatSelectionRule: string;
  refundRule: string;
  reissueRule: string;
  refundable: boolean;
  changeable: boolean;
  seatsAvailable: number;
  apiHiverVerified: boolean;
  isRecommended?: boolean;
  isLowest?: boolean;
  highlights: string[];
}

export interface GdsDistributionMeta {
  gdsSystem: 'Sabre GDS' | 'NDC Direct' | 'Amadeus / Sabre' | 'MTI GDS' | 'Duffel NDC';
  primaryChannelKey?: GdsChannelKey;
  distributionChannel: string;
  airlineIcao?: string;
  airlineCallsign?: string;
  airlineCountry?: string;
  airlineActive?: boolean;
  originIcao?: string;
  originElevationFt?: number;
  originCoords?: { lat: number; lon: number };
  destIcao?: string;
  destElevationFt?: number;
  destCoords?: { lat: number; lon: number };
  apiHiverVerified: boolean;
}

export interface FlightRuleCondition {
  allowed: boolean;
  penaltyAmount?: number;
  penaltyCurrency?: string;
  note: string;
}

export interface FlightCabinAmenities {
  wifiAvailable?: boolean;
  wifiCost?: string;
  powerAvailable?: boolean;
  seatPitch?: string;
  seatLegroom?: string;
  seatType?: string;
}

export interface FlightTechnicalStop {
  airportCode: string;
  airportName?: string;
  city?: string;
  arrivingAt?: string;
  departingAt?: string;
  durationMinutes?: number;
}

export interface FlightFareOption {
  id: string;
  tierName: string;
  channelKey?: GdsChannelKey;
  channelLabel?: string;
  rbd?: string;
  cabinCode?: 'ECO' | 'PEC' | 'BUS' | 'FST';
  cabinMarketingName?: string;
  fareBasis?: string;
  seatsAvailable?: number;
  baseFare: number;
  taxFare: number;
  totalPrice: number;
  carryOn: string;
  checkedBaggage: string;
  refundable: boolean;
  changeable: boolean;
  refundPolicyNote: string;
  refundCondition?: FlightRuleCondition;
  changeCondition?: FlightRuleCondition;
  offerExpiresAt?: string;
  emissionsKg?: number;
  conditionsOfCarriageUrl?: string;
  amenities?: FlightCabinAmenities;
}

export interface MultiCityLegInput {
  origin: string;
  destination: string;
  departureDate: string;
}

export interface GdsLegClassDetail {
  legIndex: number;
  legLabel: string;
  route: string;
  flightNumber: string;
  airline: string;
  airlineCode: string;
  rbd: string;
  cabinCode: 'ECO' | 'PEC' | 'BUS' | 'FST';
  cabinName: string;
  fareBasis: string;
  seatsAvailable: number;
  checkedBaggage: string;
  carryOn: string;
  legTotalPrice: number;
}

export interface GdsBookingClassAvailability {
  rbd: string;
  cabinCode: 'ECO' | 'PEC' | 'BUS' | 'FST';
  cabinName: string;
  fareBasis: string;
  seatsAvailable: number;
  seatStatusText: string;
  baseFare: number;
  taxFare: number;
  totalPrice: number;
  checkedBaggage: string;
  carryOn: string;
  refundable: boolean;
  changeable: boolean;
  refundPolicyNote: string;
  isSearchedCabin?: boolean;
  source?: string;
  legBreakdown?: GdsLegClassDetail[];
}

export type FlightScope = 'domestic' | 'international';

export interface ManualFlight {
  id: string;
  flightScope: FlightScope;
  airline: string;
  airlineCode: string;
  flightNumber: string;
  aircraft?: string;
  origin: string;
  originCity?: string;
  originAirport?: string;
  destination: string;
  destinationCity?: string;
  destinationAirport?: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  stops: number;
  cabinClass: string;
  basePrice: number;
  taxAmount?: number;
  currency: string;
  refundable: boolean;
  baggageAllowance?: string;
  availableSeats: number;
  active: boolean;
  createdBy: string;
  createdAt: string | number;
  updatedAt: string | number;
}

export interface FlightSegment {
  flightNumber: string;
  airline: string;
  airlineCode: string;
  aircraft?: string;
  cabinClass?: string;
  bookingCode?: string;
  origin: string;
  originCity?: string;
  originAirport?: string;
  originTerminal?: string;
  originTerminalRoad?: string;
  destination: string;
  destinationCity?: string;
  destinationAirport?: string;
  destinationTerminal?: string;
  destinationTerminalRoad?: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  distanceKm?: number;
  distanceMiles?: number;
  layoverMinutesAfter?: number;
  layoverAirportCode?: string;
  layoverAirportName?: string;
  layoverCity?: string;
  nextFlightNumber?: string;
  nextDepartureTime?: string;
  baggageCarryOn?: string;
  baggageChecked?: string;
  seatsLeft?: number;
  operatingCarrierName?: string;
  operatingCarrierCode?: string;
  operatingFlightNumber?: string;
  technicalStops?: FlightTechnicalStop[];
  amenities?: FlightCabinAmenities;
  arrivalDayOffset?: number;
}

export interface CabinClassSeatInfo {
  cabinCode: 'ECO' | 'PEC' | 'BUS' | 'FST';
  cabinName: string;
  bookingClass: string;
  availableSeats: number;
  pricePerAdult: number;
  checkedBaggage: string;
  carryOn: string;
}

export interface FlightBaggageSummary {
  carryOn: string;
  checked: string;
  checkedPieces?: number;
  checkedWeightKg?: number;
  sourceLabel?: string;
}

export interface FlightLeg {
  legIndex?: number;
  legLabel?: string;
  airline: string;
  airlineCode: string;
  flightNumber: string;
  aircraft?: string;
  origin: string;
  originCity?: string;
  originAirport?: string;
  originTerminal?: string;
  originTerminalRoad?: string;
  destination: string;
  destinationCity?: string;
  destinationAirport?: string;
  destinationTerminal?: string;
  destinationTerminalRoad?: string;
  routeCorridor?: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  distanceKm?: number;
  distanceMiles?: number;
  stops: number;
  bookingCode?: string;
  cabinName?: string;
  fareBasis?: string;
  availableSeats?: number;
  checkedBaggage?: string;
  carryOn?: string;
  legFare?: number;
  transitSummary?: string;
  segments?: FlightSegment[];
  gdsClasses?: GdsBookingClassAvailability[];
  arrivalDayOffset?: number;
  fareBrandName?: string;
  refundCondition?: FlightRuleCondition;
  changeCondition?: FlightRuleCondition;
}

export interface FlightResult {
  id: string;
  flightScope?: FlightScope;
  tripType?: 'oneway' | 'roundway' | 'multicity';
  returnDate?: string;
  airline: string;
  airlineCode: string;
  flightNumber: string;
  aircraft?: string;
  origin: string;
  originCity?: string;
  originAirport?: string;
  originTerminal?: string;
  originTerminalRoad?: string;
  destination: string;
  destinationCity?: string;
  destinationAirport?: string;
  destinationTerminal?: string;
  destinationTerminalRoad?: string;
  routeCorridor?: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  distanceKm?: number;
  distanceMiles?: number;
  stops: number;
  transitSummary?: string;
  segments?: FlightSegment[];
  returnLeg?: FlightLeg;
  multiLegs?: FlightLeg[];
  cabinClass: string;
  cabinName?: string;
  bookingCode?: string;
  availableSeats?: number;
  seatBreakdown?: CabinClassSeatInfo[];
  gdsClasses?: GdsBookingClassAvailability[];
  baggageSummary?: FlightBaggageSummary;
  basePrice: number;
  taxAmount?: number;
  currency: string;
  provider: string;
  refundable: boolean;
  loyaltyPoints?: number;
  fareOptions?: FlightFareOption[];
  channelFares?: FlightChannelFare[];
  gdsMeta?: GdsDistributionMeta;
  duffelOfferId?: string;
  duffelOfferExpiresAt?: string;
  duffelLiveMode?: boolean;
  duffelTotalAmount?: number;
  duffelBaseAmount?: number;
  duffelTaxAmount?: number;
  emissionsKg?: number;
  fareBrandName?: string;
  airlineLogoUrl?: string;
  refundCondition?: FlightRuleCondition;
  changeCondition?: FlightRuleCondition;
  conditionsOfCarriageUrl?: string;
  amenities?: FlightCabinAmenities;
  arrivalDayOffset?: number;
  carrierPriority?: 'home' | 'nearby' | 'global';
  carrierCountryCode?: string;
  carrierCountry?: string;
  routeOriginCountryCode?: string;
  routeDestCountryCode?: string;
  isNearbyCountryFlight?: boolean;
  nearbyCountryLabel?: string;
  carrierRegion?: string;
  isEuCarrier?: boolean;
  routeRegionLabel?: string;
}

export interface NearbyCountryFlightSuggestion {
  origin: string;
  originCity?: string;
  originCountryCode: string;
  destination: string;
  destinationCity: string;
  destinationAirport: string;
  destinationCountry: string;
  destinationCountryCode: string;
  distanceKm: number;
  durationMinutes: number;
  lowestFare: number;
  currency: string;
  airlineCode: string;
  airlineName: string;
  reasonLabel: string;
  isNeighborCountry: boolean;
}

export interface FlightRouteMeta {
  origin: string;
  destination: string;
  originCountryCode: string;
  originCountry: string;
  destCountryCode: string;
  destCountry: string;
  isDomestic: boolean;
  regionLabel?: string;
  isEuRoute?: boolean;
  euCarrierCount?: number;
  totalCount?: number;
  homeCarrierCount: number;
  nearbyCarrierCount: number;
  globalCarrierCount: number;
  supplementedHomeFlights: boolean;
}

export type HotelMealPlanCode = 'RO' | 'BB' | 'HB';

export interface HotelRoomOption {
  id: string;
  name: string;
  bedConfig: string;
  maxGuests: number;
  roomsLeft: number;
  rackRate: number;
  discountedRate: number;
  taxesAndFees: number;
  discountPercent: number;
  refundable: boolean;
  breakfastIncluded: boolean;
  mealPlanCode?: HotelMealPlanCode;
  mealPlanLabel?: string;
  breakfastUpgradePerNight?: number;
  halfBoardUpgradePerNight?: number;
  roomSizeSqm?: number;
  viewType?: string;
  instantConfirm?: boolean;
  freeCancellationUntil?: string;
  amenities: string[];
  imageUrl?: string;
}

export interface HotelResult {
  id: string;
  name: string;
  city: string;
  country?: string;
  address: string;
  starRating: number;
  reviewScore: number;
  reviewCount: number;
  reviewLabel?: string;
  pricePerNight: number;
  rackRatePerNight?: number;
  discountPercent?: number;
  totalBasePrice: number;
  nights: number;
  requestedRooms?: number;
  currency: string;
  freeCancellation: boolean;
  breakfastIncluded: boolean;
  coupleFriendly?: boolean;
  badgeTag?: string;
  roomsRemaining?: number;
  roomType: string;
  checkInTime?: string;
  checkOutTime?: string;
  propertyPhone?: string;
  description?: string;
  latitude?: number;
  longitude?: number;
  amenities: string[];
  nearbyLandmarks?: string[];
  policies?: string[];
  imageUrl?: string;
  galleryImages?: string[];
  provider: string;
  rooms?: HotelRoomOption[];
}

export type ApiProviderId = 'duffel' | 'apihiver' | 'booking';
export type ApiRoutingMode = 'priority_cascade' | 'quota_balanced' | 'round_robin';
export type ApiPreferProvider = 'auto' | 'duffel' | 'apihiver';
export type ApiSlotStatus =
  | 'active'
  | 'standby'
  | 'exhausted'
  | 'cooldown'
  | 'unconfigured'
  | 'disabled';

export interface ApiKeySlotSnapshot {
  slotId: string;
  provider: ApiProviderId;
  label: string;
  envVarName: string;
  configured: boolean;
  maskedFingerprint: string;
  priority: number;
  enabled: boolean;
  status: ApiSlotStatus;
  lastStatus: number | null;
  latencyMs: number | null;
  quotaLimit: number | null;
  quotaRemaining: number | null;
  quotaResetSec: number | null;
  requestsServed: number;
  failoverCount: number;
  exhaustedReason?: string;
  lastCheckedAt?: string;
  simulatedExhausted?: boolean;
}

export interface ApiPoolSummary {
  routingMode: ApiRoutingMode;
  autoFailover: boolean;
  preferProvider: ApiPreferProvider;
  totalFailovers: number;
  activeApiHiverSlotId: string | null;
  activeBookingSlotId: string | null;
  activeDuffelSlotId: string | null;
  configuredSlots: number;
  healthySlots: number;
  exhaustedSlots: number;
  slots: ApiKeySlotSnapshot[];
}

export interface SearchEngineMeta {
  activeProvider: 'duffel' | 'apihiver' | 'booking' | 'mti_gds';
  activeSlotId?: string | null;
  activeSlotLabel: string;
  routingMode: ApiRoutingMode;
  failoverTriggered: boolean;
  failoverNote?: string;
  gdsEngine: string;
  checkedAt: string;
}

export interface ApiHealthStatus {
  ok: boolean;
  duffelConfigured: boolean;
  bookingConfigured: boolean;
  apihiverConfigured?: boolean;
  engineMode?: string;
  routingMode?: ApiRoutingMode;
  autoFailover?: boolean;
  configuredSlots?: number;
  healthySlots?: number;
  exhaustedSlots?: number;
}

export interface ApiHiverAdminReport {
  engineMode: 'apihiver_primary' | 'multi_key_pool';
  checkedAt: string;
  apihiver: {
    configured: boolean;
    reachable: boolean;
    airportProbeStatus: number | null;
    airlineProbeStatus: number | null;
    status: number | null;
    latencyMs: number | null;
    service: string;
    host: string;
    activeSlotId?: string | null;
    activeSlotLabel?: string;
    rateLimit?: {
      perSecondLimit?: number | null;
      quotaLimit?: number | null;
      quotaRemaining?: number | null;
      quotaResetSec?: number | null;
    };
    cacheEntries?: number;
    sampleAirport?: ApiHiverAirportSummary | null;
    sampleAirline?: ApiHiverAirlineSummary | null;
    channels?: Array<{
      channelKey: GdsChannelKey;
      name: string;
      protocol: string;
      status: 'active' | 'standby';
    }>;
  };
  booking?: {
    configured: boolean;
    reachable: boolean;
    status: number | null;
    latencyMs: number | null;
    activeSlotId?: string | null;
    activeSlotLabel?: string;
  };
  duffel?: {
    configured: boolean;
    reachable: boolean;
    status: number | null;
    latencyMs: number | null;
    activeSlotId?: string | null;
    activeSlotLabel?: string;
    sampleSuggestionsCount?: number | null;
    liveMode?: boolean | null;
  };
  pool: ApiPoolSummary;
}

