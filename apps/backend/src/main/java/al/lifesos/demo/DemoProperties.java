package al.lifesos.demo;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "lifesos.demo")
public class DemoProperties {

	/** When true, ADMIN may reserve incoming cases and move patients (Command Center demo). */
	private boolean adminCanAssign = false;

	public boolean isAdminCanAssign() {
		return adminCanAssign;
	}

	public void setAdminCanAssign(boolean adminCanAssign) {
		this.adminCanAssign = adminCanAssign;
	}
}
