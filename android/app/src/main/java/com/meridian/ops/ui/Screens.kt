package com.meridian.ops.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp

@Composable
fun AuthScreen(viewModel: MeridianViewModel) {
    val state by viewModel.state.collectAsState()
    var isRegister by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = if (isRegister) "Create MTI Account" else "Sign in to MTI",
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.Bold
        )
        state.errorMessage?.let { msg ->
            Text(text = msg, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
        }
        if (isRegister) {
            OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Full Name") }, modifier = Modifier.fillMaxWidth())
        }
        OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("Email") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(
            value = password,
            onValueChange = { password = it },
            label = { Text("Password") },
            visualTransformation = PasswordVisualTransformation(),
            modifier = Modifier.fillMaxWidth()
        )
        Button(
            onClick = { if (isRegister) viewModel.register(name, email, password) else viewModel.signIn(email, password) },
            enabled = !state.isLoading,
            modifier = Modifier.fillMaxWidth()
        ) {
            Text(if (state.isLoading) "Processing..." else if (isRegister) "Sign Up" else "Sign In")
        }
        TextButton(onClick = { isRegister = !isRegister }) {
            Text(if (isRegister) "Already have an account? Sign In" else "Need an account? Sign Up")
        }
    }
}

@Composable
fun TravelSearchScreen(viewModel: MeridianViewModel) {
    val state by viewModel.state.collectAsState()
    var tab by remember { mutableStateOf(0) }
    var origin by remember { mutableStateOf("DAC") }
    var destination by remember { mutableStateOf("CXB") }
    var departureDate by remember { mutableStateOf("2026-12-20") }
    var hotelCity by remember { mutableStateOf("Cox's Bazar") }
    var checkOutDate by remember { mutableStateOf("2026-12-23") }
    var visaPhone by remember { mutableStateOf("+8801700000000") }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        TabRow(selectedTabIndex = tab) {
            Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text("Flight") })
            Tab(selected = tab == 1, onClick = { tab = 1 }, text = { Text("Hotel") })
            Tab(selected = tab == 2, onClick = { tab = 2 }, text = { Text("Tour") })
            Tab(selected = tab == 3, onClick = { tab = 3 }, text = { Text("Visa") })
        }

        state.statusMessage?.let { msg ->
            Text(text = msg, color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodySmall)
        }

        when (tab) {
            0 -> {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = origin, onValueChange = { origin = it }, label = { Text("From") }, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = destination, onValueChange = { destination = it }, label = { Text("To") }, modifier = Modifier.weight(1f))
                }
                OutlinedTextField(value = departureDate, onValueChange = { departureDate = it }, label = { Text("Departure YYYY-MM-DD") }, modifier = Modifier.fillMaxWidth())
                Button(onClick = { viewModel.searchFlights(origin, destination, departureDate, 1) }, modifier = Modifier.fillMaxWidth()) {
                    Text("Search Flights")
                }
            }
            1 -> {
                OutlinedTextField(value = hotelCity, onValueChange = { hotelCity = it }, label = { Text("City / Resort") }, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = departureDate, onValueChange = { departureDate = it }, label = { Text("Check-in") }, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = checkOutDate, onValueChange = { checkOutDate = it }, label = { Text("Check-out") }, modifier = Modifier.weight(1f))
                }
                Button(onClick = { viewModel.searchHotels(hotelCity, departureDate, checkOutDate, 2) }, modifier = Modifier.fillMaxWidth()) {
                    Text("Search Hotels")
                }
            }
            2 -> {
                Text("Explore Active MTI Tours", fontWeight = FontWeight.Bold)
            }
            else -> {
                OutlinedTextField(value = visaPhone, onValueChange = { visaPhone = it }, label = { Text("Contact Phone") }, modifier = Modifier.fillMaxWidth())
            }
        }

        if (state.isLoading) {
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
        }

        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            when (tab) {
                0 -> items(state.flights) { flt ->
                    OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("${flt.airline} (${flt.flightNumber})", fontWeight = FontWeight.Bold)
                            Text("${flt.origin} -> ${flt.destination} · ${flt.departureTime}")
                            Text("Fare: ${flt.currency} ${flt.basePrice} · ${flt.provider}")
                            Button(onClick = { viewModel.bookFlight(flt, departureDate, 1) }) {
                                Text("Select & Book")
                            }
                        }
                    }
                }
                1 -> items(state.hotels) { htl ->
                    OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(htl.name, fontWeight = FontWeight.Bold)
                            Text("${htl.city} · ${htl.starRating} Stars · Score ${htl.reviewScore}")
                            Text("Total: ${htl.currency} ${htl.totalBasePrice} (${htl.nights} nights)")
                        }
                    }
                }
                2 -> items(state.packages) { pkg ->
                    OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(pkg.title, fontWeight = FontWeight.Bold)
                            Text("${pkg.destination} · ${pkg.durationDays} Days · ${pkg.currency} ${pkg.basePrice}")
                            Text(pkg.description, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                else -> items(state.visaCountries) { visa ->
                    OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("${visa.countryName} (${visa.visaType})", fontWeight = FontWeight.Bold)
                            Text("Processing: ${visa.processingTime} · Fee: ${visa.currency} ${visa.processingFee}")
                            Button(onClick = { viewModel.submitVisaInquiry(visa.countryName, visaPhone, "Mobile Visa Assistance Request") }) {
                                Text("Request Visa Assistance")
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun MyTripsScreen(viewModel: MeridianViewModel) {
    val state by viewModel.state.collectAsState()
    var query by remember { mutableStateOf("") }
    val filtered = state.myBookings.filter {
        query.isBlank() || it.bookingRef.contains(query, true) || it.title.contains(query, true) || it.destination.contains(query, true)
    }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Club Limitless: ${state.userProfile?.loyaltyTier ?: "Bronze"} (${state.userProfile?.loyaltyPoints ?: 120} pts)", fontWeight = FontWeight.Bold)
        OutlinedTextField(value = query, onValueChange = { query = it }, label = { Text("Search INVWE bookings...") }, modifier = Modifier.fillMaxWidth())
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(filtered) { bk ->
                OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("${bk.bookingRef} · ${bk.title}", fontWeight = FontWeight.Bold)
                        Text("${bk.destination} · ${bk.checkInDate}")
                        Text("Status: ${bk.status.uppercase()} (${bk.paymentStatus}) · ${bk.currency} ${bk.totalAmount}")
                    }
                }
            }
        }
    }
}

@Composable
fun AdminConsoleScreen(viewModel: MeridianViewModel) {
    val state by viewModel.state.collectAsState()
    LaunchedEffect(Unit) { viewModel.loadAdminData() }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("MTI Business Admin", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        Text("Bookings: ${state.adminBookings.size} · Inquiries: ${state.adminInquiries.size} · Users: ${state.adminUsers.size}")
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(state.adminBookings) { bk ->
                OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("${bk.bookingRef} — ${bk.customerName}", fontWeight = FontWeight.Bold)
                        Text("${bk.title} · ${bk.currency} ${bk.totalAmount}")
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { viewModel.updateBookingStatusAdmin(bk.id, "confirmed", "paid") }) {
                                Text("Confirm & Mark Paid")
                            }
                            OutlinedButton(onClick = { viewModel.updateBookingStatusAdmin(bk.id, "cancelled", "refunded") }) {
                                Text("Cancel")
                            }
                        }
                    }
                }
            }
            items(state.adminInquiries) { inq ->
                OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("Lead: ${inq.name} · ${inq.inquiryType}", fontWeight = FontWeight.Bold)
                        Text("${inq.countryOrDestination} (${inq.status})")
                        Button(onClick = { viewModel.updateInquiryStatusAdmin(inq.id, "resolved") }) {
                            Text("Mark Resolved")
                        }
                    }
                }
            }
        }
    }
}
