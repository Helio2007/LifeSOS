package al.lifesos.er;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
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

	public static final Set<String> TARGETS = Set.of("ALL", "ER-A", "ER-B", "TRAUMA", "ICU", "TRIAGE");

	private final JdbcTemplate jdbc;
	private final ErAccess access;
	private final ErEventPublisher events;

	public ChatService(JdbcTemplate jdbc, ErAccess access, ErEventPublisher events) {
		this.jdbc = jdbc;
		this.access = access;
		this.events = events;
	}

	public List<Map<String, Object>> list() {
		return jdbc.query(
				"""
						SELECT m.id, m.body, m.target, m.created_at, u.first_name, u.last_name, u.role
						FROM team_messages m
						JOIN users u ON u.id = m.author_id
						ORDER BY m.created_at DESC
						LIMIT 80
						""",
				(rs, i) -> message(
						rs.getString("id"),
						null,
						rs.getString("target"),
						"ROOM",
						rs.getString("body"),
						null,
						rs.getString("first_name") + " " + rs.getString("last_name"),
						rs.getString("role"),
						iso(rs.getTimestamp("created_at"))));
	}

	@Transactional
	public Map<String, Object> post(StaffPrincipal actor, ChatRequest body) {
		requireChat(actor);
		if (body == null || body.body() == null || body.body().isBlank()) {
			throw ApiException.badRequest("Message is required");
		}
		String target = body.target() == null || body.target().isBlank() ? "ALL" : body.target().strip();
		if (!TARGETS.contains(target)) {
			throw ApiException.badRequest("Unknown chat target");
		}
		requireRoomTarget(actor, target);
		String text = body.body().strip();
		UUID id = UUID.randomUUID();
		Instant now = Instant.now();
		jdbc.update(
				"INSERT INTO team_messages (id, author_id, body, target, created_at) VALUES (?, ?, ?, ?, ?)",
				id, actor.userId(), text, target, Timestamp.from(now));
		UUID channelId = roomChannelId(target);
		if (channelId != null) {
			jdbc.update(
					"INSERT INTO chat_messages (id, channel_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
					id, channelId, actor.userId(), text, Timestamp.from(now));
		}
		Map<String, Object> payload = message(
				id.toString(),
				channelId != null ? channelId.toString() : null,
				target,
				"ROOM",
				text,
				actor.userId().toString(),
				actor.name(),
				actor.role(),
				now.toString());
		events.publishChat(payload);
		return payload;
	}

	public List<Map<String, Object>> channels(StaffPrincipal actor) {
		requireChat(actor);
		List<String> rooms = access.chatZoneCodes(actor);
		List<Map<String, Object>> out = jdbc.query(
				"""
						SELECT id, kind, code, title
						FROM chat_channels
						WHERE kind = 'ROOM'
						ORDER BY CASE code WHEN 'ALL' THEN 0 ELSE 1 END, code
						""",
				(rs, i) -> channelRow(
						rs.getString("id"),
						"ROOM",
						rs.getString("code"),
						rs.getString("title"),
						null,
						null));
		out = out.stream()
				.filter(row -> {
					String code = row.get("code") != null ? String.valueOf(row.get("code")) : "";
					return "ALL".equals(code) || rooms.contains(code);
				})
				.toList();
		List<Map<String, Object>> listed = new java.util.ArrayList<>(out);
		listed.addAll(dmChannels(actor));
		return listed;
	}

	public List<Map<String, Object>> messages(StaffPrincipal actor, UUID channelId) {
		requireChannel(actor, channelId);
		return jdbc.query(
				"""
						SELECT m.id, m.body, m.created_at, m.author_id, m.channel_id,
						       c.kind, c.code, u.first_name, u.last_name, u.role
						FROM chat_messages m
						JOIN chat_channels c ON c.id = m.channel_id
						JOIN users u ON u.id = m.author_id
						WHERE m.channel_id = ?
						ORDER BY m.created_at
						LIMIT 200
						""",
				(rs, i) -> message(
						rs.getString("id"),
						rs.getString("channel_id"),
						rs.getString("code") != null ? rs.getString("code") : "DM",
						rs.getString("kind"),
						rs.getString("body"),
						rs.getString("author_id"),
						rs.getString("first_name") + " " + rs.getString("last_name"),
						rs.getString("role"),
						iso(rs.getTimestamp("created_at"))),
				channelId);
	}

	@Transactional
	public Map<String, Object> postToChannel(StaffPrincipal actor, UUID channelId, String body) {
		requireChannel(actor, channelId);
		if (body == null || body.isBlank()) {
			throw ApiException.badRequest("Message is required");
		}
		String text = body.strip();
		UUID id = UUID.randomUUID();
		Instant now = Instant.now();
		jdbc.update(
				"INSERT INTO chat_messages (id, channel_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
				id, channelId, actor.userId(), text, Timestamp.from(now));
		Map<String, Object> channel = channelMeta(channelId);
		String kind = String.valueOf(channel.get("kind"));
		String code = channel.get("code") != null ? String.valueOf(channel.get("code")) : "DM";
		if ("ROOM".equals(kind) && code != null) {
			jdbc.update(
					"INSERT INTO team_messages (id, author_id, body, target, created_at) VALUES (?, ?, ?, ?, ?)",
					id, actor.userId(), text, code, Timestamp.from(now));
		}
		Map<String, Object> payload = message(
				id.toString(),
				channelId.toString(),
				code,
				kind,
				text,
				actor.userId().toString(),
				actor.name(),
				actor.role(),
				now.toString());
		events.publishChat(payload);
		return payload;
	}

	@Transactional
	public Map<String, Object> openDm(StaffPrincipal actor, UUID otherUserId) {
		requireChat(actor);
		if (otherUserId == null) {
			throw ApiException.badRequest("userId is required");
		}
		if (otherUserId.equals(actor.userId())) {
			throw ApiException.badRequest("Cannot message yourself");
		}
		Integer exists = jdbc.queryForObject(
				"SELECT count(*) FROM users WHERE id = ? AND status = 'ACTIVE'", Integer.class, otherUserId);
		if (exists == null || exists == 0) {
			throw ApiException.notFound("Unknown coworker");
		}
		List<UUID> existing = jdbc.query(
				"""
						SELECT c.id
						FROM chat_channels c
						JOIN chat_channel_members a ON a.channel_id = c.id AND a.user_id = ?
						JOIN chat_channel_members b ON b.channel_id = c.id AND b.user_id = ?
						WHERE c.kind = 'DM'
						  AND (SELECT count(*) FROM chat_channel_members m WHERE m.channel_id = c.id) = 2
						""",
				(rs, i) -> rs.getObject("id", UUID.class),
				actor.userId(),
				otherUserId);
		UUID channelId = existing.isEmpty() ? UUID.randomUUID() : existing.get(0);
		if (existing.isEmpty()) {
			String title = actor.name() + " · " + coworkerName(otherUserId);
			jdbc.update(
					"INSERT INTO chat_channels (id, kind, title) VALUES (?, 'DM', ?)",
					channelId, title);
			jdbc.update(
					"INSERT INTO chat_channel_members (channel_id, user_id) VALUES (?, ?), (?, ?)",
					channelId, actor.userId(), channelId, otherUserId);
		}
		return channelMeta(channelId);
	}

	private List<Map<String, Object>> dmChannels(StaffPrincipal actor) {
		return jdbc.query(
				"""
						SELECT c.id, c.title, u.id AS peer_id, u.first_name, u.last_name, u.role
						FROM chat_channels c
						JOIN chat_channel_members me ON me.channel_id = c.id AND me.user_id = ?
						JOIN chat_channel_members other ON other.channel_id = c.id AND other.user_id <> ?
						JOIN users u ON u.id = other.user_id
						WHERE c.kind = 'DM'
						ORDER BY u.last_name, u.first_name
						""",
				(rs, i) -> channelRow(
						rs.getString("id"),
						"DM",
						null,
						rs.getString("first_name") + " " + rs.getString("last_name"),
						rs.getString("peer_id"),
						rs.getString("role")),
				actor.userId(),
				actor.userId());
	}

	private void requireChannel(StaffPrincipal actor, UUID channelId) {
		requireChat(actor);
		Map<String, Object> meta = channelMeta(channelId);
		String kind = String.valueOf(meta.get("kind"));
		if ("ROOM".equals(kind)) {
			String code = meta.get("code") != null ? String.valueOf(meta.get("code")) : "";
			requireRoomTarget(actor, code);
			return;
		}
		Integer member = jdbc.queryForObject(
				"SELECT count(*) FROM chat_channel_members WHERE channel_id = ? AND user_id = ?",
				Integer.class,
				channelId,
				actor.userId());
		if (member == null || member == 0) {
			throw ApiException.forbidden("This conversation is not assigned to you");
		}
	}

	private void requireRoomTarget(StaffPrincipal actor, String target) {
		if ("ALL".equals(target) || "TRIAGE".equals(target)) {
			return;
		}
		if (!access.canChatZone(actor, target)) {
			throw ApiException.forbidden("This room is not assigned to you");
		}
	}

	private void requireChat(StaffPrincipal actor) {
		if (actor == null || !Set.of("HEAD_DOCTOR", "DOCTOR", "ADMIN").contains(actor.role())) {
			throw ApiException.forbidden("This account cannot use team chat");
		}
	}

	private UUID roomChannelId(String target) {
		List<UUID> rows = jdbc.query(
				"SELECT id FROM chat_channels WHERE kind = 'ROOM' AND code = ?",
				(rs, i) -> rs.getObject("id", UUID.class),
				target);
		return rows.isEmpty() ? null : rows.get(0);
	}

	private Map<String, Object> channelMeta(UUID channelId) {
		List<Map<String, Object>> rows = jdbc.query(
				"SELECT id, kind, code, title FROM chat_channels WHERE id = ?",
				(rs, i) -> channelRow(
						rs.getString("id"),
						rs.getString("kind"),
						rs.getString("code"),
						rs.getString("title"),
						null,
						null),
				channelId);
		if (rows.isEmpty()) {
			throw ApiException.notFound("Unknown channel");
		}
		return rows.get(0);
	}

	private String coworkerName(UUID userId) {
		List<String> rows = jdbc.query(
				"SELECT first_name || ' ' || last_name FROM users WHERE id = ?",
				(rs, i) -> rs.getString(1),
				userId);
		return rows.isEmpty() ? "Staff" : rows.get(0);
	}

	private static Map<String, Object> channelRow(
			String id, String kind, String code, String title, String peerId, String peerRole) {
		Map<String, Object> row = new LinkedHashMap<>();
		row.put("id", id);
		row.put("kind", kind);
		row.put("code", code);
		row.put("title", title);
		row.put("peerId", peerId);
		row.put("peerRole", peerRole);
		return row;
	}

	private static Map<String, Object> message(
			String id,
			String channelId,
			String target,
			String kind,
			String body,
			String authorId,
			String author,
			String authorRole,
			String createdAt) {
		Map<String, Object> row = new LinkedHashMap<>();
		row.put("id", id);
		row.put("channelId", channelId);
		row.put("target", target);
		row.put("kind", kind);
		row.put("body", body);
		row.put("authorId", authorId);
		row.put("author", author);
		row.put("authorRole", authorRole);
		row.put("createdAt", createdAt);
		return row;
	}

	private static String iso(Timestamp value) {
		return value == null ? Instant.now().toString() : value.toInstant().toString();
	}

}
