package com.meridian.ops.data

import com.meridian.ops.BuildConfig
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.GET
import retrofit2.http.Query

interface MeridianApiService {
    @GET("api/flights/search")
    suspend fun searchFlights(
        @Query("origin") origin: String,
        @Query("destination") destination: String,
        @Query("departureDate") departureDate: String,
        @Query("adults") adults: Int = 1,
        @Query("cabinClass") cabinClass: String = "ECO"
    ): FlightSearchResponse

    @GET("api/hotels/search")
    suspend fun searchHotels(
        @Query("city") city: String,
        @Query("checkInDate") checkInDate: String,
        @Query("checkOutDate") checkOutDate: String,
        @Query("adults") adults: Int = 2,
        @Query("rooms") rooms: Int = 1
    ): HotelSearchResponse

    companion object {
        fun create(): MeridianApiService {
            return Retrofit.Builder()
                .baseUrl(BuildConfig.API_BASE_URL)
                .addConverterFactory(GsonConverterFactory.create())
                .build()
                .create(MeridianApiService::class.java)
        }
    }
}
