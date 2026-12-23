package al.lifesos.rfid;

import org.springframework.http.HttpStatus;

public class RfidException extends RuntimeException {

	private final HttpStatus status;
	private final String code;
	private final String uid;

	public RfidException(HttpStatus status, String code, String uid, String message) {
		super(message);
		this.status = status;
		this.code = code;
		this.uid = uid;
	}

	public HttpStatus getStatus() {
		return status;
	}

	public String getCode() {
		return code;
	}

	public String getUid() {
		return uid;
	}

}
