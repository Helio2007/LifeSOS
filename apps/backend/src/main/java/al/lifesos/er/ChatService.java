package al.lifesos.er;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import al.lifesos.api.ApiException;
import al.lifesos.security.StaffPrincipal;

@Service
public class ChatService {

	private static final Set<String> TARGETS = Set.of("ALL", "ER-A", "ER-B", "TRAUMA", "ICU", "TRIAGE");

	private final JdbcTemplate jdbc;
	private final ErEventPublisher events;

	public ChatService(JdbcTemplate jdbc, ErEventPublisher events) {
		this.jdbc = jdbc;
		this.events = events;
	}

	public List<Map<String, Object>> list() {
		return jdbc.queryForList(
				"""
						SELECT m.id, m.body, m.target, m.created_at AS "createdAt",
						       u.id AS "authorId",
						       u.first_name || ' ' || u.last_name AS author,
						       u.role AS "authorRole"
						FROM team_messages m
						JOIN users u ON u.id = m.author_id
						ORDER BY m.created_at ASC
						LIMIT 80
						""");
	}

	@Transactional
	public Map<String, Object> post(StaffPrincipal actor, ChatRequest body) {
		if (actor == null) {
			throw ApiException.forbidden("Sign in to chat");
		}
		if (body == null || body.body() == null || body.body().isBlank()) {
			throw ApiException.badRequest("Message text is required");
		}
		String target = body.target() == null || body.target().isBlank()
				? "ALL"
				: body.target().strip().toUpperCase(Locale.ROOT);
		if (!TARGETS.contains(target)) {
			throw ApiException.badRequest("target must be ALL, a room code, or TRIAGE");
		}
		UUID id = UUID.randomUUID();
		jdbc.update(
				"""
						INSERT INTO team_messages (id, author_id, body, target)
						VALUES (?, ?, ?, ?)
						""",
				id, actor.userId(), body.body().strip(), target);
		Map<String, Object> payload = new LinkedHashMap<>();
		payload.put("id", id.toString());
		payload.put("body", body.body().strip());
		payload.put("target", target);
		payload.put("authorId", actor.userId().toString());
		payload.put("author", actor.name());
		payload.put("authorRole", actor.role());
		events.publishChat(payload);
		return payload;
	}

}
