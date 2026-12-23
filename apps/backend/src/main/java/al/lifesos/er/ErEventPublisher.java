package al.lifesos.er;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import al.lifesos.security.WsDestinations;

@Service
public class ErEventPublisher {

	private final SimpMessagingTemplate messaging;
	private final JdbcTemplate jdbc;

	public ErEventPublisher(SimpMessagingTemplate messaging, JdbcTemplate jdbc) {
		this.messaging = messaging;
		this.jdbc = jdbc;
	}

	public void publish(String type, String zoneCode, Object payload) {
		Map<String, Object> event = new LinkedHashMap<>();
		event.put("type", type);
		event.put("occurredAt", Instant.now().toString());
		event.put("payload", payload);
		if (zoneCode != null && !zoneCode.isBlank()) {
			messaging.convertAndSend(WsDestinations.ER_ALERTS + "/" + zoneCode, (Object) event);
		}
		else if ("announcement".equals(type) || "emergency.created".equals(type)
				|| "ambulance.location".equals(type)) {
			List<String> codes = jdbc.queryForList("SELECT code FROM hospital_zones", String.class);
			for (String code : codes) {
				messaging.convertAndSend(WsDestinations.ER_ALERTS + "/" + code, (Object) event);
			}
		}
		messaging.convertAndSend(WsDestinations.ER_ALERTS, (Object) event);
		messaging.convertAndSend(WsDestinations.COMMAND_CENTER, (Object) event);
	}

	public void publishChat(Object payload) {
		Map<String, Object> event = new LinkedHashMap<>();
		event.put("type", "chat.message");
		event.put("occurredAt", Instant.now().toString());
		event.put("payload", payload);
		messaging.convertAndSend(WsDestinations.CHAT, (Object) event);
		messaging.convertAndSend(WsDestinations.COMMAND_CENTER, (Object) event);
		messaging.convertAndSend(WsDestinations.ER_ALERTS, (Object) event);
	}

}
