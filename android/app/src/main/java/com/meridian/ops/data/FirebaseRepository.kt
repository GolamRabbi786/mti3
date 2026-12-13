package com.meridian.ops.data

import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.UserProfileChangeRequest
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import kotlinx.coroutines.tasks.await

class FirebaseRepository(
    private val auth: FirebaseAuth = FirebaseAuth.getInstance(),
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(
        FirebaseApp.getInstance(),
        "ai-studio-remixmtimalihatr-8cbd89b3-0a31-4196-bc42-1284577c3e3a"
    )
) {
    companion object {
        private val BOOTSTRAP_ADMIN_EMAILS = setOf(
            "abubokkor3.1416@gmail.com",
            "mdharunorroshid2000786@gmail.com",
            "golamrabbiofficial786@gmail.com",
            "husanayarabegum@gmail.com",
            "g.rabbiofficials@gmail.com",
            "golamrabbi25042000@gmail.com"
        )
        private val VALID_BOOKING_TYPES = setOf("flight", "hotel", "package", "tour", "giftcard")
        private val VALID_INQUIRY_TYPES = setOf("visa_assistance", "tour_consultation", "custom_tour", "support_chat")
        private val VALID_ROLES = setOf("customer", "staff", "manager", "admin")
    }

    fun currentUser() = auth.currentUser

    suspend fun signIn(email: String, password: String): UserProfile {
        val res = auth.signInWithEmailAndPassword(email.trim(), password).await()
        val user = res.user ?: error("Authentication failed")
        return ensureUserProfile(user.uid, user.email.orEmpty(), user.displayName.orEmpty(), user.isEmailVerified)
    }

    suspend fun register(name: String, email: String, password: String): UserProfile {
        val res = auth.createUserWithEmailAndPassword(email.trim(), password).await()
        val user = res.user ?: error("Registration failed")
        if (name.isNotBlank()) {
            user.updateProfile(UserProfileChangeRequest.Builder().setDisplayName(name.trim()).build()).await()
        }
        return ensureUserProfile(user.uid, user.email.orEmpty(), name.trim(), user.isEmailVerified)
    }

    fun signOut() = auth.signOut()

    suspend fun ensureUserProfile(
        uid: String,
        email: String,
        displayName: String,
        emailVerified: Boolean
    ): UserProfile {
        val safeEmail = email.trim().ifBlank { "guest@maliha.local" }.take(200)
        val safeDisplayName = displayName.trim()
            .ifBlank { safeEmail.substringBefore("@").ifBlank { "Traveler" } }
            .take(100)
        val isBootstrapAdmin = emailVerified && BOOTSTRAP_ADMIN_EMAILS.contains(safeEmail.lowercase())

        val docRef = db.collection("users").document(uid)
        val snap = docRef.get().await()
        if (snap.exists()) {
            val existing = snap.toObject(UserProfile::class.java)
                ?: UserProfile(uid = uid, email = safeEmail, displayName = safeDisplayName)
            if (isBootstrapAdmin) {
                val adminRef = db.collection("admins").document(uid)
                val adminSnap = adminRef.get().await()
                if (!adminSnap.exists()) {
                    adminRef.set(
                        hashMapOf(
                            "uid" to uid,
                            "email" to safeEmail,
                            "grantedBy" to "bootstrap",
                            "createdAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                }
                if (existing.role != "admin" || existing.accountStatus != "active") {
                    docRef.update(
                        mapOf(
                            "role" to "admin",
                            "accountStatus" to "active",
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                    return existing.copy(role = "admin", accountStatus = "active")
                }
            }
            return existing
        }

        val role = if (isBootstrapAdmin) "admin" else "customer"
        val payload = hashMapOf(
            "uid" to uid,
            "email" to safeEmail,
            "displayName" to safeDisplayName,
            "phone" to "",
            "company" to "",
            "role" to role,
            "accountStatus" to "active",
            "avatarUrl" to "",
            "nationality" to "Bangladesh",
            "loyaltyPoints" to 120,
            "loyaltyTier" to "Bronze",
            "createdAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp()
        )
        docRef.set(payload).await()
        if (isBootstrapAdmin) {
            val adminRef = db.collection("admins").document(uid)
            val adminSnap = adminRef.get().await()
            if (!adminSnap.exists()) {
                adminRef.set(
                    hashMapOf(
                        "uid" to uid,
                        "email" to safeEmail,
                        "grantedBy" to "bootstrap",
                        "createdAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
        }
        return UserProfile(uid = uid, email = safeEmail, displayName = safeDisplayName, role = role)
    }

    suspend fun fetchGlobalSettings(): BusinessSettings {
        val snap = db.collection("settings").document("global").get().await()
        return snap.toObject(BusinessSettings::class.java) ?: BusinessSettings()
    }

    suspend fun fetchActivePackages(): List<TravelPackage> {
        val snap = db.collection("packages")
            .whereEqualTo("active", true)
            .limit(50)
            .get()
            .await()
        return snap.toObjects(TravelPackage::class.java)
    }

    suspend fun fetchActivePromotions(): List<Promotion> {
        val snap = db.collection("promotions")
            .whereEqualTo("active", true)
            .limit(50)
            .get()
            .await()
        return snap.toObjects(Promotion::class.java)
    }

    suspend fun fetchActiveVisaCountries(): List<VisaCountry> {
        val snap = db.collection("visa_countries")
            .whereEqualTo("active", true)
            .limit(50)
            .get()
            .await()
        return snap.toObjects(VisaCountry::class.java)
    }

    suspend fun submitInquiry(inquiry: Inquiry): String {
        val id = "inq_${System.currentTimeMillis()}"
        val safeType = if (VALID_INQUIRY_TYPES.contains(inquiry.inquiryType)) inquiry.inquiryType else "visa_assistance"
        val safeEmail = inquiry.email.trim().let { if (it.length >= 3) it else "guest@maliha.local" }.take(200)
        val payload = hashMapOf(
            "id" to id,
            "userId" to (auth.currentUser?.uid ?: inquiry.userId),
            "inquiryType" to safeType,
            "name" to inquiry.name.trim().ifBlank { "Traveler" }.take(100),
            "email" to safeEmail,
            "phone" to inquiry.phone.trim().take(32),
            "countryOrDestination" to inquiry.countryOrDestination.trim().take(120),
            "message" to inquiry.message.trim().take(1000),
            "status" to "new",
            "createdAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp()
        )
        db.collection("inquiries").document(id).set(payload).await()
        return id
    }

    suspend fun fetchAllInquiriesAdmin(): List<Inquiry> {
        val snap = db.collection("inquiries")
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .limit(100)
            .get()
            .await()
        return snap.toObjects(Inquiry::class.java)
    }

    suspend fun updateInquiryStatusAdmin(id: String, status: String) {
        db.collection("inquiries").document(id).update(
            mapOf("status" to status, "updatedAt" to FieldValue.serverTimestamp())
        ).await()
    }

    suspend fun fetchUserBookings(uid: String): List<Booking> {
        val snap = db.collection("bookings")
            .whereEqualTo("userId", uid)
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .limit(100)
            .get()
            .await()
        return snap.toObjects(Booking::class.java)
    }

    suspend fun fetchAllBookingsAdmin(): List<Booking> {
        val snap = db.collection("bookings")
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .limit(200)
            .get()
            .await()
        return snap.toObjects(Booking::class.java)
    }

    suspend fun fetchAllUsersAdmin(): List<UserProfile> {
        val snap = db.collection("users")
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .limit(200)
            .get()
            .await()
        return snap.toObjects(UserProfile::class.java)
    }

    suspend fun createBooking(booking: Booking): String {
        val id = "bk_${System.currentTimeMillis()}"
        val safeBookingRef = booking.bookingRef.trim().let { if (it.length >= 4) it else "MTI-${System.currentTimeMillis().toString().takeLast(6)}" }.take(32)
        val safeEmail = booking.customerEmail.trim().let { if (it.length >= 3) it else "guest@maliha.local" }.take(200)
        val safeType = if (VALID_BOOKING_TYPES.contains(booking.bookingType)) booking.bookingType else "flight"
        val safeTitle = booking.title.trim().let { if (it.length >= 2) it else "Travel Reservation" }.take(180)
        val safeCurrency = booking.currency.trim().let { if (it.length >= 3) it else "USD" }.take(8)
        val safeProvider = booking.provider.trim().let { if (it.length >= 2) it else "MTI Desk" }.take(60)
        val safeCheckIn = booking.checkInDate.trim().let { if (it.length >= 4) it else "2026-01-01" }.take(32)
        val payload = hashMapOf(
            "id" to id,
            "bookingRef" to safeBookingRef,
            "userId" to (auth.currentUser?.uid ?: booking.userId),
            "customerName" to booking.customerName.trim().ifBlank { "Traveler" }.take(100),
            "customerEmail" to safeEmail,
            "customerPhone" to booking.customerPhone.trim().take(32),
            "bookingType" to safeType,
            "title" to safeTitle,
            "subtitle" to booking.subtitle.trim().take(220),
            "origin" to booking.origin.trim().take(80),
            "destination" to booking.destination.trim().ifBlank { "TBD" }.take(120),
            "checkInDate" to safeCheckIn,
            "checkOutDate" to booking.checkOutDate.trim().take(32),
            "travelersCount" to booking.travelersCount.coerceIn(1, 20),
            "baseAmount" to booking.baseAmount.coerceIn(0.0, 100000000.0),
            "markupAmount" to booking.markupAmount.coerceIn(0.0, 50000000.0),
            "taxAmount" to booking.taxAmount.coerceIn(0.0, 50000000.0),
            "discountAmount" to booking.discountAmount.coerceIn(0.0, 50000000.0),
            "totalAmount" to booking.totalAmount.coerceIn(0.0, 200000000.0),
            "currency" to safeCurrency,
            "provider" to safeProvider,
            "externalRef" to booking.externalRef.trim().take(120),
            "promoCode" to booking.promoCode.trim().take(40),
            "paymentMethod" to booking.paymentMethod.trim().take(60),
            "addonsSummary" to booking.addonsSummary.trim().take(240),
            "status" to "pending",
            "paymentStatus" to "unpaid",
            "notes" to booking.notes.trim().take(500),
            "createdAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp()
        )
        db.collection("bookings").document(id).set(payload).await()
        return id
    }

    suspend fun updateBookingStatusAdmin(bookingId: String, status: String, paymentStatus: String) {
        db.collection("bookings").document(bookingId).update(
            mapOf(
                "status" to status,
                "paymentStatus" to paymentStatus,
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
    }

    suspend fun updateUserRoleAdmin(target: UserProfile, newRole: String, actorUid: String) {
        val safeRole = if (VALID_ROLES.contains(newRole)) newRole else "customer"
        db.collection("users").document(target.uid).update(
            mapOf(
                "role" to safeRole,
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
        val adminRef = db.collection("admins").document(target.uid)
        val adminSnap = adminRef.get().await()
        if (safeRole == "admin") {
            if (!adminSnap.exists()) {
                adminRef.set(
                    hashMapOf(
                        "uid" to target.uid,
                        "email" to target.email.trim().let { if (it.length >= 3) it else "admin@maliha.local" }.take(200),
                        "grantedBy" to actorUid,
                        "createdAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
        } else if (target.uid != actorUid && adminSnap.exists()) {
            adminRef.delete().await()
        }
    }
}
