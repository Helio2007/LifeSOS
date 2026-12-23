package al.lifesos.security;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.user.SimpUserRegistry;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionConnectedEvent;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

@Component
public class WsSessionTracker {

	private static final Logger log = LoggerFactory.getLogger(WsSessionTracker.class);

	private final ConcurrentHashMap<String, String> sessions = new ConcurrentHashMap<>();
	private final SimpUserRegistry users;

	public WsSessionTracker(SimpUserRegistry users) {
		this.users = users;
	}

	@EventListener
	public void onConnected(SessionConnectedEvent event) {
		String sessionId = event.getMessage().getHeaders().get("simpSessionId", String.class);
		String user = event.getUser() != null ? event.getUser().getName() : "anonymous";
		if (sessionId != null) {
			sessions.put(sessionId, user);
		}
		log.info("WS CONNECTED user={} session={} sessions={}", user, sessionId, sessions.size());
	}

	@EventListener
	public void onDisconnect(SessionDisconnectEvent event) {
		if (event.getSessionId() != null) {
			sessions.remove(event.getSessionId());
		}
		String user = event.getUser() != null ? event.getUser().getName() : "anonymous";
		log.info("WS DISCONNECTED user={} session={} sessions={}", user, event.getSessionId(), sessions.size());
	}

	public Map<String, Object> snapshot() {
		return Map.of(
				"sessions", sessions.size(),
				"users", sessions.values().stream().distinct().toList(),
				"registryUsers", users.getUserCount(),
				"sessionIds", List.copyOf(sessions.keySet()));
	}

	public List<String> onlineUserIds() {
		return sessions.values().stream()
				.map(name -> {
					int cut = name.indexOf(':');
					return cut > 0 ? name.substring(0, cut) : name;
				})
				.filter(id -> !id.isBlank() && !"anonymous".equals(id))
				.distinct()
				.collect(Collectors.toList());
	}

}
