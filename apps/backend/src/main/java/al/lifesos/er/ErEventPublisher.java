package al.lifesos.er;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import al.lifesos.security.WsDestinations;

@Service
public class ErEventPublisher {

	private final SimpMessagingTemplate messaging;

	public ErEventPublisher(SimpMessagingTemplate messaging) {
		this.messaging = messaging;
	}

	public void publish(String type, String zoneCode, Object payload) {
		Map<String, Object> event = new LinkedHashMap<>();
		event.put("type", type);
		event.put("occurredAt", Instant.now().toString());
		event.put("payload", payload);
		if (zoneCode != null && !zoneCode.isBlank()) {
			messaging.convertAndSend(WsDestinations.ER_ALERTS + "/" + zoneCode, (Object) event);
		}
		messaging.convertAndSend(WsDestinations.ER_ALERTS, (Object) event);
		messaging.convertAndSend(WsDestinations.COMMAND_CENTER, (Object) event);
	}

}
