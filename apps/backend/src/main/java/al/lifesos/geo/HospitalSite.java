package al.lifesos.geo;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class HospitalSite {

	private final double lat;
	private final double lng;
	private final double geofenceMeters;

	public HospitalSite(
			@Value("${lifesos.hospital.lat}") double lat,
			@Value("${lifesos.hospital.lng}") double lng,
			@Value("${lifesos.hospital.geofence-meters}") double geofenceMeters) {
		this.lat = lat;
		this.lng = lng;
		this.geofenceMeters = geofenceMeters;
	}

	public double lat() {
		return lat;
	}

	public double lng() {
		return lng;
	}

	public double geofenceMeters() {
		return geofenceMeters;
	}

	public double metersTo(double latitude, double longitude) {
		return haversineMeters(lat, lng, latitude, longitude);
	}

	public static double haversineMeters(double lat1, double lon1, double lat2, double lon2) {
		double earth = 6_371_000;
		double dLat = Math.toRadians(lat2 - lat1);
		double dLon = Math.toRadians(lon2 - lon1);
		double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
				+ Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
						* Math.sin(dLon / 2) * Math.sin(dLon / 2);
		return 2 * earth * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
	}

	public int etaMinutes(double latitude, double longitude, Double speedKmh) {
		double km = metersTo(latitude, longitude) / 1000.0;
		double speed = speedKmh == null || speedKmh < 5 ? 28.0 : speedKmh;
		return Math.max(1, (int) Math.round((km / speed) * 60.0));
	}

}
