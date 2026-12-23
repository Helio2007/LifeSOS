package al.lifesos.security;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class JwtService {

	private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
	private static final Base64.Decoder B64D = Base64.getUrlDecoder();

	private final byte[] secret;
	private final long ttlSeconds;

	public JwtService(
			@Value("${lifesos.jwt.secret}") String secret,
			@Value("${lifesos.jwt.ttl-seconds:28800}") long ttlSeconds) {
		this.secret = secret.getBytes(StandardCharsets.UTF_8);
		this.ttlSeconds = ttlSeconds;
	}

	public String issue(UUID userId, String role, String name) {
		long now = Instant.now().getEpochSecond();
		String header = B64.encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));
		String payload = B64.encodeToString(("{"
				+ "\"sub\":\"" + userId + "\","
				+ "\"role\":\"" + json(role) + "\","
				+ "\"name\":\"" + json(name) + "\","
				+ "\"iat\":" + now + ","
				+ "\"exp\":" + (now + ttlSeconds)
				+ "}").getBytes(StandardCharsets.UTF_8));
		String body = header + "." + payload;
		return body + "." + sign(body);
	}

	public StaffPrincipal parse(String token) {
		if (token == null || token.isBlank()) {
			throw new IllegalArgumentException("missing token");
		}
		String raw = token.startsWith("Bearer ") ? token.substring(7).strip() : token.strip();
		String[] parts = raw.split("\\.");
		if (parts.length != 3) {
			throw new IllegalArgumentException("malformed token");
		}
		if (!sign(parts[0] + "." + parts[1]).equals(parts[2])) {
			throw new IllegalArgumentException("bad signature");
		}
		String json = new String(B64D.decode(parts[1]), StandardCharsets.UTF_8);
		long exp = Long.parseLong(claim(json, "exp"));
		if (exp < Instant.now().getEpochSecond()) {
			throw new IllegalArgumentException("expired");
		}
		return new StaffPrincipal(
				UUID.fromString(claim(json, "sub")),
				claim(json, "role"),
				claim(json, "name"));
	}

	private String sign(String body) {
		try {
			Mac mac = Mac.getInstance("HmacSHA256");
			mac.init(new SecretKeySpec(secret, "HmacSHA256"));
			return B64.encodeToString(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));
		}
		catch (Exception ex) {
			throw new IllegalStateException("JWT HMAC failed", ex);
		}
	}

	private static String json(String value) {
		return value.replace("\\", "\\\\").replace("\"", "\\\"");
	}

	private static String claim(String json, String key) {
		String needle = "\"" + key + "\":";
		int i = json.indexOf(needle);
		if (i < 0) {
			throw new IllegalArgumentException("missing claim " + key);
		}
		int start = i + needle.length();
		if (json.charAt(start) == '"') {
			int end = json.indexOf('"', start + 1);
			return json.substring(start + 1, end);
		}
		int end = start;
		while (end < json.length() && "0123456789-".indexOf(json.charAt(end)) >= 0) {
			end++;
		}
		return json.substring(start, end);
	}

}
