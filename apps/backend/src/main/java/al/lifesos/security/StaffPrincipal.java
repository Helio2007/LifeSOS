package al.lifesos.security;

import java.security.Principal;
import java.util.UUID;

public record StaffPrincipal(UUID userId, String role, String name) implements Principal {

	@Override
	public String getName() {
		return userId + ":" + role;
	}

}
