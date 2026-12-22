package al.lifesos.security;

import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;
import org.springframework.web.socket.server.support.DefaultHandshakeHandler;

import al.lifesos.er.ErAccess;

@Configuration
@EnableWebSocketMessageBroker
public class WsConfig implements WebSocketMessageBrokerConfigurer {

	private final JwtService jwt;
	private final ErAccess access;

	public WsConfig(JwtService jwt, ErAccess access) {
		this.jwt = jwt;
		this.access = access;
	}

	@Override
	public void registerStompEndpoints(StompEndpointRegistry registry) {
		registry.addEndpoint("/ws")
				.setAllowedOriginPatterns("*", "file://*", "file://**", "null")
				.setHandshakeHandler(new DefaultHandshakeHandler() {
					@Override
					protected boolean isValidOrigin(ServerHttpRequest request) {
						return true;
					}
				});
	}

	@Override
	public void configureMessageBroker(MessageBrokerRegistry registry) {
		registry.enableSimpleBroker(WsDestinations.ER_ALERTS, WsDestinations.COMMAND_CENTER);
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
					String auth = accessor.getFirstNativeHeader("Authorization");
					StaffPrincipal principal = jwt.parse(auth);
					accessor.setUser(new UsernamePasswordAuthenticationToken(principal, null));
				}
				if (StompCommand.SUBSCRIBE.equals(accessor.getCommand())) {
					if (!(accessor.getUser() instanceof UsernamePasswordAuthenticationToken token)
							|| !(token.getPrincipal() instanceof StaffPrincipal principal)
							|| !access.canSubscribe(principal, accessor.getDestination())) {
						throw new org.springframework.security.access.AccessDeniedException(
								"This role cannot subscribe to " + accessor.getDestination());
					}
				}
				return message;
			}
		});
	}

}
