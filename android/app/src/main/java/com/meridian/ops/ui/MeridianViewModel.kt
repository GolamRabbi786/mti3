package com.meridian.ops.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.meridian.ops.data.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.math.round

data class MeridianUiState(
    val userProfile: UserProfile? = null,
    val settings: BusinessSettings = BusinessSettings(),
    val flights: List<FlightResult> = emptyList(),
    val hotels: List<HotelResult> = emptyList(),
    val packages: List<TravelPackage> = emptyList(),
    val promotions: List<Promotion> = emptyList(),
    val visaCountries: List<VisaCountry> = emptyList(),
    val myBookings: List<Booking> = emptyList(),
    val adminBookings: List<Booking> = emptyList(),
    val adminUsers: List<UserProfile> = emptyList(),
    val adminInquiries: List<Inquiry> = emptyList(),
    val isLoading: Boolean = false,
    val errorMessage: String? = null,
    val statusMessage: String? = null
)

class MeridianViewModel(
    private val repo: FirebaseRepository = FirebaseRepository(),
    private val api: MeridianApiService = MeridianApiService.create()
) : ViewModel() {

    private val _state = MutableStateFlow(MeridianUiState())
    val state: StateFlow<MeridianUiState> = _state.asStateFlow()

    init {
        refreshBootstrap()
    }

    fun refreshBootstrap() {
        viewModelScope.launch {
            runCatching {
                val settings = repo.fetchGlobalSettings()
                val pkgs = repo.fetchActivePackages()
                val promos = repo.fetchActivePromotions()
                val visas = repo.fetchActiveVisaCountries()
                _state.update {
                    it.copy(
                        settings = settings,
                        packages = pkgs,
                        promotions = promos,
                        visaCountries = visas
                    )
                }
                repo.currentUser()?.let { user ->
                    val profile = repo.ensureUserProfile(
                        user.uid,
                        user.email.orEmpty(),
                        user.displayName.orEmpty(),
                        user.isEmailVerified
                    )
                    _state.update { it.copy(userProfile = profile) }
                    loadTrips()
                }
            }
        }
    }

    fun signIn(email: String, password: String) {
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, errorMessage = null) }
            runCatching { repo.signIn(email, password) }
                .onSuccess { profile ->
                    _state.update { it.copy(userProfile = profile, isLoading = false) }
                    loadTrips()
                }
                .onFailure { err ->
                    _state.update { it.copy(isLoading = false, errorMessage = err.message) }
                }
        }
    }

    fun register(name: String, email: String, password: String) {
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, errorMessage = null) }
            runCatching { repo.register(name, email, password) }
                .onSuccess { profile ->
                    _state.update { it.copy(userProfile = profile, isLoading = false) }
                }
                .onFailure { err ->
                    _state.update { it.copy(isLoading = false, errorMessage = err.message) }
                }
        }
    }

    fun signOut() {
        repo.signOut()
        _state.update {
            it.copy(
                userProfile = null,
                myBookings = emptyList(),
                adminBookings = emptyList(),
                adminUsers = emptyList(),
                adminInquiries = emptyList()
            )
        }
    }

    fun searchFlights(origin: String, destination: String, departureDate: String, adults: Int) {
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, errorMessage = null) }
            runCatching { api.searchFlights(origin.uppercase(), destination.uppercase(), departureDate, adults) }
                .onSuccess { res ->
                    _state.update { it.copy(flights = res.results, isLoading = false, statusMessage = res.note) }
                }
                .onFailure { err ->
                    _state.update { it.copy(isLoading = false, errorMessage = err.message) }
                }
        }
    }

    fun searchHotels(city: String, checkInDate: String, checkOutDate: String, adults: Int) {
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, errorMessage = null) }
            runCatching { api.searchHotels(city, checkInDate, checkOutDate, adults) }
                .onSuccess { res ->
                    _state.update { it.copy(hotels = res.results, isLoading = false, statusMessage = res.note) }
                }
                .onFailure { err ->
                    _state.update { it.copy(isLoading = false, errorMessage = err.message) }
                }
        }
    }

    fun bookFlight(flight: FlightResult, departureDate: String, travelers: Int) {
        val profile = _state.value.userProfile ?: run {
            _state.update { it.copy(errorMessage = "Please sign in to place a reservation.") }
            return
        }
        val settings = _state.value.settings
        val base = round(flight.basePrice * travelers * 100) / 100
        val markup = round((base * (settings.flightMarkupPercent / 100.0) + settings.serviceFeeFlat) * 100) / 100
        val tax = round(((base + markup) * (settings.taxPercent / 100.0)) * 100) / 100
        val total = round((base + markup + tax) * 100) / 100

        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, errorMessage = null) }
            val ref = "INVWE${(10000000..99999999).random()}"
            val booking = Booking(
                bookingRef = ref,
                userId = profile.uid,
                customerName = profile.displayName,
                customerEmail = profile.email,
                bookingType = "flight",
                title = "${flight.airline} (${flight.origin} -> ${flight.destination})",
                subtitle = "${flight.flightNumber} · ${flight.cabinClass}",
                origin = flight.origin,
                destination = flight.destination,
                checkInDate = departureDate,
                travelersCount = travelers,
                baseAmount = base,
                markupAmount = markup,
                taxAmount = tax,
                totalAmount = total,
                currency = flight.currency,
                provider = flight.provider,
                externalRef = flight.id
            )
            runCatching { repo.createBooking(booking) }
                .onSuccess {
                    _state.update { it.copy(isLoading = false, statusMessage = "Reservation $ref created") }
                    loadTrips()
                }
                .onFailure { err ->
                    _state.update { it.copy(isLoading = false, errorMessage = err.message) }
                }
        }
    }

    fun submitVisaInquiry(countryName: String, phone: String, message: String) {
        val profile = _state.value.userProfile ?: return
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, errorMessage = null) }
            runCatching {
                repo.submitInquiry(
                    Inquiry(
                        userId = profile.uid,
                        inquiryType = "visa_assistance",
                        name = profile.displayName,
                        email = profile.email,
                        phone = phone,
                        countryOrDestination = countryName,
                        message = message
                    )
                )
            }.onSuccess { id ->
                _state.update { it.copy(isLoading = false, statusMessage = "Visa assistance logged ($id)") }
            }.onFailure { err ->
                _state.update { it.copy(isLoading = false, errorMessage = err.message) }
            }
        }
    }

    fun loadTrips() {
        val uid = _state.value.userProfile?.uid ?: return
        viewModelScope.launch {
            runCatching { repo.fetchUserBookings(uid) }
                .onSuccess { list -> _state.update { it.copy(myBookings = list) } }
                .onFailure { err -> _state.update { it.copy(errorMessage = err.message) } }
        }
    }

    fun loadAdminData() {
        val role = _state.value.userProfile?.role ?: "customer"
        if (role !in listOf("staff", "manager", "admin")) return
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true) }
            runCatching {
                val bks = repo.fetchAllBookingsAdmin()
                val usrs = repo.fetchAllUsersAdmin()
                val inqs = repo.fetchAllInquiriesAdmin()
                _state.update {
                    it.copy(
                        adminBookings = bks,
                        adminUsers = usrs,
                        adminInquiries = inqs,
                        isLoading = false
                    )
                }
            }.onFailure { err ->
                _state.update { it.copy(isLoading = false, errorMessage = err.message) }
            }
        }
    }

    fun updateBookingStatusAdmin(bookingId: String, status: String, paymentStatus: String) {
        viewModelScope.launch {
            runCatching { repo.updateBookingStatusAdmin(bookingId, status, paymentStatus) }
                .onSuccess { loadAdminData() }
                .onFailure { err -> _state.update { it.copy(errorMessage = err.message) } }
        }
    }

    fun updateInquiryStatusAdmin(inquiryId: String, status: String) {
        viewModelScope.launch {
            runCatching { repo.updateInquiryStatusAdmin(inquiryId, status) }
                .onSuccess { loadAdminData() }
                .onFailure { err -> _state.update { it.copy(errorMessage = err.message) } }
        }
    }

    fun updateUserRoleAdmin(target: UserProfile, role: String) {
        val actorUid = _state.value.userProfile?.uid ?: return
        viewModelScope.launch {
            runCatching { repo.updateUserRoleAdmin(target, role, actorUid) }
                .onSuccess { loadAdminData() }
                .onFailure { err -> _state.update { it.copy(errorMessage = err.message) } }
        }
    }
}
