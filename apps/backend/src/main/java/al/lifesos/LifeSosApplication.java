package al.lifesos;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration;

import al.lifesos.demo.DemoProperties;

@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
@EnableConfigurationProperties(DemoProperties.class)
public class LifeSosApplication {

	public static void main(String[] args) {
		SpringApplication.run(LifeSosApplication.class, args);
	}

}
