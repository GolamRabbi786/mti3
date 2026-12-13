package com.meridian.ops

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.FlightTakeoff
import androidx.compose.material.icons.filled.Luggage
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.lifecycle.viewmodel.compose.viewModel
import com.meridian.ops.ui.*

class MainActivity : ComponentActivity() {
    @OptIn(ExperimentalMaterial3Api::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                val vm: MeridianViewModel = viewModel()
                val state by vm.state.collectAsState()
                var currentTab by remember { mutableStateOf(0) }

                Scaffold(
                    topBar = {
                        TopAppBar(
                            title = { Text("Maliha Travels (MTI)") },
                            actions = {
                                if (state.userProfile != null) {
                                    TextButton(onClick = { vm.signOut() }) {
                                        Text("Sign Out")
                                    }
                                }
                            }
                        )
                    },
                    bottomBar = {
                        if (state.userProfile != null) {
                            NavigationBar {
                                NavigationBarItem(
                                    selected = currentTab == 0,
                                    onClick = { currentTab = 0 },
                                    icon = { Icon(Icons.Default.FlightTakeoff, contentDescription = "Book") },
                                    label = { Text("Book") }
                                )
                                NavigationBarItem(
                                    selected = currentTab == 1,
                                    onClick = { currentTab = 1 },
                                    icon = { Icon(Icons.Default.Luggage, contentDescription = "Trips") },
                                    label = { Text("Trips") }
                                )
                                if (state.userProfile?.role in listOf("staff", "manager", "admin")) {
                                    NavigationBarItem(
                                        selected = currentTab == 2,
                                        onClick = { currentTab = 2 },
                                        icon = { Icon(Icons.Default.AdminPanelSettings, contentDescription = "Admin") },
                                        label = { Text("Admin") }
                                    )
                                }
                            }
                        }
                    }
                ) { padding ->
                    Surface(modifier = Modifier.padding(padding)) {
                        if (state.userProfile == null) {
                            AuthScreen(vm)
                        } else {
                            when (currentTab) {
                                0 -> TravelSearchScreen(vm)
                                1 -> MyTripsScreen(vm)
                                2 -> AdminConsoleScreen(vm)
                            }
                        }
                    }
                }
            }
        }
    }
}
