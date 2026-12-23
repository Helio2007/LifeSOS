package al.lifesos.security;

import java.util.List;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
public class SecurityConfig {

	private final JwtAuthFilter jwtAuthFilter;

	public SecurityConfig(JwtAuthFilter jwtAuthFilter) {
		this.jwtAuthFilter = jwtAuthFilter;
	}

	@Bean
	SecurityFilterChain api(HttpSecurity http) throws Exception {
		http.csrf(csrf -> csrf.disable())
				.cors(Customizer.withDefaults())
				.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
				.authorizeHttpRequests(auth -> auth
						.requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
						.requestMatchers("/actuator/health", "/actuator/info", "/actuator/flyway").permitAll()
						.requestMatchers("/api/db/status").permitAll()
						.requestMatchers("/api/rfid/verify", "/api/rfid/demo-cards", "/api/rfid/bind",
								"/api/rfid/bind-targets")
						.permitAll()
						.requestMatchers("/ws/**").permitAll()
						.requestMatchers("/api/ws/stats").authenticated()
						.requestMatchers(HttpMethod.POST, "/api/er/intake")
						.hasAnyRole("HEAD_DOCTOR", "DOCTOR", "ADMIN")
						.requestMatchers(HttpMethod.PATCH, "/api/er/intake/*")
						.hasAnyRole("HEAD_DOCTOR", "DOCTOR", "ADMIN")
						.requestMatchers("/api/er/directory", "/api/er/chat", "/api/er/chat/**",
								"/api/er/presence")
						.hasAnyRole("HEAD_DOCTOR", "DOCTOR", "ADMIN")
						.requestMatchers(HttpMethod.POST, "/api/er/emergencies/*/notes")
						.hasAnyRole("HEAD_DOCTOR", "DOCTOR", "ADMIN")
						.requestMatchers(HttpMethod.POST, "/api/er/moves", "/api/er/reserves",
								"/api/er/emergencies/*/arrived")
						.hasAnyRole("HEAD_DOCTOR", "ADMIN")
						.requestMatchers(HttpMethod.POST, "/api/er/shifts")
						.hasRole("HEAD_DOCTOR")
						.requestMatchers(HttpMethod.PATCH, "/api/er/emergencies/*/status",
								"/api/er/rooms/*", "/api/er/beds/*")
						.hasRole("HEAD_DOCTOR")
						.requestMatchers("/api/er/**").hasAnyRole("DOCTOR", "HEAD_DOCTOR")
						.requestMatchers("/api/admin/**").hasRole("ADMIN")
						.requestMatchers("/api/demo/**").hasRole("ADMIN")
						.requestMatchers(HttpMethod.POST, "/api/ambulances/*/location").hasRole("PARAMEDIC")
						.requestMatchers("/api/mobile/**").hasRole("PARAMEDIC")
						.anyRequest().authenticated())
				.exceptionHandling(ex -> ex
						.authenticationEntryPoint((req, res, e) -> {
							res.setStatus(HttpStatus.UNAUTHORIZED.value());
							res.setContentType(MediaType.APPLICATION_JSON_VALUE);
							res.getWriter().write("{\"error\":\"UNAUTHENTICATED\",\"message\":\"Scan a card or sign in\"}");
						})
						.accessDeniedHandler((req, res, e) -> {
							res.setStatus(HttpStatus.FORBIDDEN.value());
							res.setContentType(MediaType.APPLICATION_JSON_VALUE);
							res.getWriter().write("{\"error\":\"FORBIDDEN\",\"message\":\"This account cannot use this app\"}");
						}))
				.addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class);
		return http.build();
	}

	@Bean
	CorsConfigurationSource corsConfigurationSource() {
		CorsConfiguration cors = new CorsConfiguration();
		cors.setAllowedOriginPatterns(List.of(
				"http://127.0.0.1:*",
				"http://localhost:*",
				"file://**",
				"file://*",
				"file://",
				"null"));
		cors.setAllowedMethods(List.of("GET", "POST", "PATCH", "OPTIONS"));
		cors.setAllowedHeaders(List.of("*"));
		cors.setExposedHeaders(List.of("Authorization"));
		UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
		source.registerCorsConfiguration("/**", cors);
		return source;
	}

}
