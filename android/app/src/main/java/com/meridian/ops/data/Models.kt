package com.meridian.ops.data

import com.google.firebase.Timestamp

data class UserProfile(
    val uid: String = "",
    val email: String = "",
    val displayName: String = "",
    val phone: String = "",
    val company: String = "",
    val role: String = "customer", // customer | staff | manager | admin
    val accountStatus: String = "active", // active | suspended
    val avatarUrl: String = "",
    val firstName: String = "",
    val lastName: String = "",
    val nationality: String = "Bangladesh",
    val passportNumber: String = "",
    val loyaltyPoints: Int = 120,
    val loyaltyTier: String = "Bronze",
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
)

data class Booking(
    val id: String = "",
    val bookingRef: String = "",
    val userId: String = "",
    val customerName: String = "",
    val customerEmail: String = "",
    val customerPhone: String = "",
    val bookingType: String = "flight", // flight | hotel | package | tour | giftcard
    val title: String = "",
    val subtitle: String = "",
    val origin: String = "",
    val destination: String = "",
    val checkInDate: String = "",
    val checkOutDate: String = "",
    val travelersCount: Int = 1,
    val baseAmount: Double = 0.0,
    val markupAmount: Double = 0.0,
    val taxAmount: Double = 0.0,
    val discountAmount: Double = 0.0,
    val totalAmount: Double = 0.0,
    val currency: String = "USD",
    val provider: String = "",
    val externalRef: String = "",
    val promoCode: String = "",
    val paymentMethod: String = "",
    val addonsSummary: String = "",
    val status: String = "pending", // pending | confirmed | checked_in | completed | cancelled
    val paymentStatus: String = "unpaid", // unpaid | paid | refunded
    val notes: String = "",
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
)

data class TravelPackage(
    val id: String = "",
    val code: String = "",
    val title: String = "",
    val category: String = "corporate_retreat",
    val origin: String = "",
    val destination: String = "",
    val durationDays: Int = 3,
    val basePrice: Double = 0.0,
    val currency: String = "USD",
    val availableSlots: Int = 0,
    val featured: Boolean = false,
    val active: Boolean = true,
    val imageUrl: String = "",
    val description: String = "",
    val inclusions: String = "",
    val exclusions: String = "",
    val timingInfo: String = "",
    val createdBy: String = "",
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
)

data class Promotion(
    val id: String = "",
    val code: String = "",
    val title: String = "",
    val subtitle: String = "",
    val badgeText: String = "",
    val category: String = "flight",
    val section: String = "hot_deal",
    val discountType: String = "percent",
    val discountValue: Double = 0.0,
    val validUntil: String = "",
    val secret: Boolean = false,
    val active: Boolean = true
)

data class VisaCountry(
    val id: String = "",
    val countryCode: String = "",
    val countryName: String = "",
    val visaType: String = "Tourist Visa",
    val processingTime: String = "",
    val processingFee: Double = 0.0,
    val currency: String = "USD",
    val requirementsSummary: String = "",
    val importantNotes: String = "",
    val active: Boolean = true
)

data class Inquiry(
    val id: String = "",
    val userId: String = "",
    val inquiryType: String = "visa_assistance",
    val name: String = "",
    val email: String = "",
    val phone: String = "",
    val countryOrDestination: String = "",
    val message: String = "",
    val status: String = "new",
    val adminNotes: String = ""
)

data class BusinessSettings(
    val id: String = "global",
    val companyName: String = "Maliha Travels International (MTI)",
    val brandShortName: String = "MTI",
    val supportEmail: String = "info@malihatravels.com",
    val supportPhone: String = "+88 09678 332211",
    val whatsappNumber: String = "+880 1711-000000",
    val bankAccountInfo: String = "",
    val officeAddress1: String = "",
    val officeAddress2: String = "",
    val officeAddress3: String = "",
    val heroHeadline: String = "Find Flights, Hotels, Tours & Visa Worldwide",
    val heroSubtitle: String = "",
    val storyTag: String = "MTI Stories",
    val storyTitle: String = "Season of Travel",
    val storySubtitle: String = "",
    val enableFlights: Boolean = true,
    val enableHotels: Boolean = true,
    val enableTours: Boolean = true,
    val enableVisa: Boolean = true,
    val enableGiftCards: Boolean = true,
    val defaultCurrency: String = "BDT",
    val exchangeRateBdt: Double = 120.0,
    val flightMarkupPercent: Double = 4.5,
    val hotelMarkupPercent: Double = 6.0,
    val serviceFeeFlat: Double = 2.0,
    val taxPercent: Double = 5.0,
    val announcementBanner: String = "",
    val maintenanceMode: Boolean = false,
    val allowNewRegistrations: Boolean = true,
    val updatedBy: String = "system"
)

data class FlightResult(
    val id: String = "",
    val airline: String = "",
    val airlineCode: String = "",
    val flightNumber: String = "",
    val origin: String = "",
    val destination: String = "",
    val departureTime: String = "",
    val arrivalTime: String = "",
    val durationMinutes: Int = 0,
    val stops: Int = 0,
    val cabinClass: String = "ECO",
    val basePrice: Double = 0.0,
    val currency: String = "USD",
    val provider: String = "",
    val refundable: Boolean = false
)

data class ManualFlight(
    val id: String = "",
    val flightScope: String = "domestic", // domestic | international
    val airline: String = "",
    val airlineCode: String = "",
    val flightNumber: String = "",
    val aircraft: String = "",
    val origin: String = "",
    val originCity: String = "",
    val originAirport: String = "",
    val destination: String = "",
    val destinationCity: String = "",
    val destinationAirport: String = "",
    val departureTime: String = "",
    val arrivalTime: String = "",
    val durationMinutes: Int = 60,
    val stops: Int = 0,
    val cabinClass: String = "ECO",
    val basePrice: Double = 0.0,
    val taxAmount: Double = 0.0,
    val currency: String = "USD",
    val refundable: Boolean = true,
    val baggageAllowance: String = "20kg Checked + 7kg Cabin",
    val availableSeats: Int = 30,
    val active: Boolean = true,
    val createdBy: String = ""
)

data class HotelResult(
    val id: String = "",
    val name: String = "",
    val city: String = "",
    val address: String = "",
    val starRating: Int = 4,
    val reviewScore: Double = 8.5,
    val reviewCount: Int = 0,
    val pricePerNight: Double = 0.0,
    val totalBasePrice: Double = 0.0,
    val nights: Int = 1,
    val currency: String = "USD",
    val freeCancellation: Boolean = true,
    val breakfastIncluded: Boolean = false,
    val roomType: String = "",
    val provider: String = ""
)

data class FlightSearchResponse(
    val source: String = "",
    val live: Boolean = false,
    val note: String? = null,
    val results: List<FlightResult> = emptyList()
)

data class HotelSearchResponse(
    val source: String = "",
    val live: Boolean = false,
    val note: String? = null,
    val results: List<HotelResult> = emptyList()
)
