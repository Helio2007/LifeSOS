package al.lifesos.api;

import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import al.lifesos.rfid.RfidException;

@RestControllerAdvice
public class ApiExceptionHandler {

	@ExceptionHandler(RfidException.class)
	public ResponseEntity<Map<String, Object>> rfid(RfidException ex) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("error", ex.getCode());
		body.put("uid", ex.getUid());
		body.put("message", ex.getMessage());
		return ResponseEntity.status(ex.getStatus()).body(body);
	}

	@ExceptionHandler(ApiException.class)
	public ResponseEntity<Map<String, Object>> api(ApiException ex) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("error", ex.getCode());
		body.put("message", ex.getMessage());
		return ResponseEntity.status(ex.getStatus()).body(body);
	}

	@ExceptionHandler(IllegalStateException.class)
	public ResponseEntity<Map<String, Object>> illegal(IllegalStateException ex) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("error", "DEMO_FAILED");
		body.put("message", ex.getMessage());
		if (ex.getCause() != null) {
			body.put("cause", ex.getCause().getClass().getSimpleName() + ": " + ex.getCause().getMessage());
		}
		return ResponseEntity.status(500).body(body);
	}

}
