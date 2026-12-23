package al.lifesos.security;

import java.security.Principal;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.socket.server.support.DefaultHandshakeHandler;

import al.lifesos.er.ErAccess;

@Configuration
@EnableWebSocketMessageBroker
public class WsConfig implements WebSocketMessageBrokerConfigurer {

	private static final Logger log = LoggerFactory.getLogger(WsConfig.class);

	private final JwtService jwt;
	private final ErAccess access;
	private final TaskScheduler wsHeartbeatScheduler;

	public WsConfig(JwtService jwt, ErAccess access, @Qualifier("wsHeartbeatScheduler") TaskScheduler wsHeartbeatScheduler) {
		this.jwt = jwt;
		this.access = access;
		this.wsHeartbeatScheduler = wsHeartbeatScheduler;
	}

	@Override
	public void registerStompEndpoints(StompEndpointRegistry registry) {
		registry.addEndpoint("/ws")
				.setAllowedOriginPatterns("*", "file://*", "file://**", "null", "http://127.0.0.1:*", "http://localhost:*")
				.addInterceptors(new HandshakeInterceptor() {
					@Override
					public boolean beforeHandshake(
							ServerHttpRequest request,
							ServerHttpResponse response,
							WebSocketHandler wsHandler,
							Map<String, Object> attributes) {
						String query = request.getURI().getQuery();
						if (query != null) {
							for (String part : query.split("&")) {
								int eq = part.indexOf('=');
								if (eq > 0 && "access_token".equals(part.substring(0, eq))) {
									attributes.put("access_token", part.substring(eq + 1));
								}
							}
						}
						if (request instanceof ServletServerHttpRequest servlet) {
							String auth = servlet.getServletRequest().getHeader("Authorization");
							if (auth != null && !auth.isBlank()) {
								attributes.put("access_token", auth);
							}
						}
						return true;
					}

					@Override
					public void afterHandshake(
							ServerHttpRequest request,
							ServerHttpResponse response,
							WebSocketHandler wsHandler,
							Exception exception) {
						if (exception != null) {
							log.warn("WS handshake failed: {}", exception.getMessage());
						}
					}
				})
				.setHandshakeHandler(new DefaultHandshakeHandler() {
					@Override
					protected boolean isValidOrigin(ServerHttpRequest request) {
						return true;
					}

					@Override
					protected Principal determineUser(
							ServerHttpRequest request, WebSocketHandler wsHandler, Map<String, Object> attributes) {
						Object token = attributes.get("access_token");
						if (token instanceof String raw && !raw.isBlank()) {
							try {
								StaffPrincipal principal = jwt.parse(raw);
								return authenticated(principal);
							}
							catch (RuntimeException ex) {
								log.debug("WS handshake token ignored: {}", ex.getMessage());
							}
						}
						return super.determineUser(request, wsHandler, attributes);
					}
				});
	}

	@Override
	public void configureMessageBroker(MessageBrokerRegistry registry) {
		registry.enableSimpleBroker(WsDestinations.ER_ALERTS, WsDestinations.COMMAND_CENTER, "/topic/chat")
				.setHeartbeatValue(new long[] { 10000, 10000 })
				.setTaskScheduler(wsHeartbeatScheduler);
		registry.setApplicationDestinationPrefixes("/app");
	}

	@Override
	public void configureClientInboundChannel(ChannelRegistration registration) {
		registration.interceptors(new ChannelInterceptor() {
			@Override
			public Message<?> preSend(Message<?> message, MessageChannel channel) {
				StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
				if (accessor == null) {
					return message;
				}
				if (StompCommand.CONNECT.equals(accessor.getCommand())) {
					StaffPrincipal principal = principalFrom(accessor);
					accessor.setUser(authenticated(principal));
				}
				if (StompCommand.SUBSCRIBE.equals(accessor.getCommand())) {
					StaffPrincipal principal = principalOf(accessor.getUser());
					if (principal == null || !access.canSubscribe(principal, accessor.getDestination())) {
						throw new org.springframework.security.access.AccessDeniedException(
								"This role cannot subscribe to " + accessor.getDestination());
					}
				}
				return message;
			}
		});
	}

	private StaffPrincipal principalFrom(StompHeaderAccessor accessor) {
		String auth = accessor.getFirstNativeHeader("Authorization");
		if (auth == null || auth.isBlank()) {
			Object sessionToken = accessor.getSessionAttributes() != null
					? accessor.getSessionAttributes().get("access_token")
					: null;
			if (sessionToken instanceof String raw) {
				auth = raw;
			}
		}
		try {
			return jwt.parse(auth);
		}
		catch (RuntimeException ex) {
			log.warn("STOMP CONNECT rejected: {}", ex.getMessage());
			throw new org.springframework.security.authentication.BadCredentialsException("STOMP token rejected");
		}
	}

	private static StaffPrincipal principalOf(Principal user) {
		if (user instanceof UsernamePasswordAuthenticationToken token
				&& token.getPrincipal() instanceof StaffPrincipal principal) {
			return principal;
		}
		if (user instanceof StaffPrincipal principal) {
			return principal;
		}
		return null;
	}

	private static UsernamePasswordAuthenticationToken authenticated(StaffPrincipal principal) {
		return new UsernamePasswordAuthenticationToken(
				principal,
				"n/a",
				List.of(new SimpleGrantedAuthority("ROLE_" + principal.role())));
	}

}
