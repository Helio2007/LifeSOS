package al.lifesos.security;

import java.util.UUID;

public record StaffPrincipal(UUID userId, String role, String name) {
}
