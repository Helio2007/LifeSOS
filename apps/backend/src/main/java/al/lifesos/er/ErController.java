package al.lifesos.er;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import al.lifesos.api.ApiException;
import al.lifesos.fleet.AmbulanceGpsService;
import al.lifesos.rfid.RfidService;
import al.lifesos.rfid.RfidVerifyResponse;
import al.lifesos.security.StaffPrincipal;
import al.lifesos.security.WsSessionTracker;

@RestController
@RequestMapping("/api/er")
public class ErController {

	private final ErQueryService er;
	private final ErCommandService commands;
	private final ErAccess access;
	private final RfidService rfid;
	private final AmbulanceGpsService gps;
	private final TriageService triage;
	private final ChatService chat;
	private final WsSessionTracker tracker;

	public ErController(
			ErQueryService er,
			ErCommandService commands,
			ErAccess access,
			RfidService rfid,
			AmbulanceGpsService gps,
			TriageService triage,
			ChatService chat,
			WsSessionTracker tracker) {
		this.er = er;
		this.commands = commands;
		this.access = access;
		this.rfid = rfid;
		this.gps = gps;
		this.triage = triage;
		this.chat = chat;
		this.tracker = tracker;
	}

	@GetMapping("/me")
	public RfidVerifyResponse me(Authentication authentication) {
		StaffPrincipal principal = principal(authentication);
		return rfid.sessionFor(principal.userId());
	}

	@GetMapping("/rooms")
	public List<ErRoomView> rooms(Authentication authentication) {
		return er.roomsFor(principal(authentication));
	}

	@GetMapping("/rooms/{code}")
	public ErRoomView room(@PathVariable String code, Authentication authentication) {
		StaffPrincipal principal = principal(authentication);
		access.requireZone(principal, code);
		return er.room(code);
	}

	@PatchMapping("/rooms/{code}")
	public ErRoomView patchRoom(
			@PathVariable String code, @RequestBody RoomStatusRequest body, Authentication authentication) {
		return commands.setRoomStatus(principal(authentication), code, body == null ? null : body.status());
	}

	@GetMapping("/emergencies")
	public List<ErCaseView> emergencies(Authentication authentication) {
		return er.emergenciesFor(principal(authentication));
	}

	@GetMapping("/emergencies/{id}")
	public ErCaseView emergency(@PathVariable UUID id, Authentication authentication) {
		StaffPrincipal principal = principal(authentication);
		access.requireEmergency(principal, id);
		return er.emergency(id);
	}

	@PatchMapping("/emergencies/{id}/status")
	public ErCaseView changeStatus(
			@PathVariable UUID id, @RequestBody StatusRequest body, Authentication authentication) {
		return commands.changeStatus(principal(authentication), id, body == null ? null : body.status());
	}

	@PostMapping("/emergencies/{id}/notes")
	public ErCaseView addNote(
			@PathVariable UUID id, @RequestBody NoteRequest body, Authentication authentication) {
		return commands.addNote(
				principal(authentication),
				id,
				body == null ? null : body.text(),
				body == null ? null : body.category());
	}

	@PostMapping("/emergencies/{id}/treatments")
	public ErCaseView addTreatment(
			@PathVariable UUID id, @RequestBody TreatmentRequest body, Authentication authentication) {
		return commands.addTreatment(principal(authentication), id, body);
	}

	@GetMapping("/ambulances")
	public List<Map<String, Object>> ambulances() {
		return gps.fleet();
	}

	@GetMapping("/directory")
	public Map<String, Object> directory() {
		return er.directory();
	}

	@GetMapping("/chat")
	public List<Map<String, Object>> chat() {
		return chat.list();
	}

	@PostMapping("/chat")
	public Map<String, Object> postChat(@RequestBody ChatRequest body, Authentication authentication) {
		return chat.post(principal(authentication), body);
	}

	@GetMapping("/chat/channels")
	public List<Map<String, Object>> chatChannels(Authentication authentication) {
		return chat.channels(principal(authentication));
	}

	@GetMapping("/chat/channels/{id}/messages")
	public List<Map<String, Object>> chatMessages(@PathVariable UUID id, Authentication authentication) {
		return chat.messages(principal(authentication), id);
	}

	@PostMapping("/chat/channels/{id}/messages")
	public Map<String, Object> postChannelMessage(
			@PathVariable UUID id, @RequestBody ChannelMessageRequest body, Authentication authentication) {
		return chat.postToChannel(principal(authentication), id, body == null ? null : body.body());
	}

	@PostMapping("/chat/dm")
	public Map<String, Object> openDm(@RequestBody DmRequest body, Authentication authentication) {
		if (body == null || body.userId() == null || body.userId().isBlank()) {
			throw ApiException.badRequest("userId is required");
		}
		return chat.openDm(principal(authentication), parseUuid(body.userId(), "userId"));
	}

	@GetMapping("/presence")
	public Map<String, Object> presence() {
		return Map.of("userIds", tracker.onlineUserIds());
	}

	@PostMapping("/intake")
	public ErCaseView intake(@RequestBody IntakeRequest body, Authentication authentication) {
		return triage.create(principal(authentication), body);
	}

	@PatchMapping("/intake/{id}")
	public ErCaseView patchIntake(
			@PathVariable UUID id, @RequestBody IntakeRequest body, Authentication authentication) {
		return triage.update(principal(authentication), id, body);
	}

	@PostMapping("/reserves")
	public ErCaseView reserve(@RequestBody MoveRequest body, Authentication authentication) {
		if (body == null || body.emergencyId() == null || body.toBedId() == null) {
			throw ApiException.badRequest("emergencyId and toBedId are required");
		}
		return commands.reserve(principal(authentication), parseUuid(body.emergencyId(), "emergencyId"),
				parseUuid(body.toBedId(), "toBedId"));
	}

	@PostMapping("/emergencies/{id}/arrived")
	public ErCaseView arrived(@PathVariable UUID id, Authentication authentication) {
		return commands.arrive(principal(authentication), id);
	}

	@PostMapping("/moves")
	public ErCaseView move(@RequestBody MoveRequest body, Authentication authentication) {
		if (body == null || body.emergencyId() == null || body.toBedId() == null) {
			throw ApiException.badRequest("emergencyId and toBedId are required");
		}
		return commands.move(principal(authentication), parseUuid(body.emergencyId(), "emergencyId"),
				parseUuid(body.toBedId(), "toBedId"));
	}

	@PatchMapping("/beds/{id}")
	public BedView patchBed(
			@PathVariable UUID id, @RequestBody BedStatusRequest body, Authentication authentication) {
		return commands.setBedStatus(principal(authentication), id, body == null ? null : body.status());
	}

	@PostMapping("/shifts")
	public Map<String, Object> assignShift(@RequestBody ShiftRequest body, Authentication authentication) {
		return commands.assignShift(principal(authentication), body);
	}

	private static StaffPrincipal principal(Authentication authentication) {
		return (StaffPrincipal) authentication.getPrincipal();
	}

	private static UUID parseUuid(String value, String field) {
		try {
			return UUID.fromString(value);
		}
		catch (IllegalArgumentException ex) {
			throw ApiException.badRequest("Invalid " + field);
		}
	}

}
