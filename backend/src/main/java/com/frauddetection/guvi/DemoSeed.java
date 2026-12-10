package com.fraudx.guvi;

import java.math.BigDecimal;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/** Only runs under the explicit 'demo' profile. Never use these sample accounts/data in production. */
@Component
@Profile("demo")
public class DemoSeed {
    private final JdbcTemplate jdbc;
    private final PasswordEncoder encoder;
    private final KnnModel model;
    @Value("${fraudx.demo.admin-password}") private String adminPassword;
    @Value("${fraudx.demo.user-password}") private String userPassword;
    public DemoSeed(JdbcTemplate jdbc,PasswordEncoder encoder,KnnModel model){
        this.jdbc=jdbc;this.encoder=encoder;this.model=model;
    }
    @EventListener(ApplicationReadyEvent.class)
    public void initialize(){
        if(adminPassword.isBlank()||userPassword.isBlank())
            throw new IllegalStateException("Set DEMO_ADMIN_PASSWORD and DEMO_USER_PASSWORD before starting demo profile");
        account("admin",adminPassword,"ADMIN");
        account("user",userPassword,"USER");
        Integer count=jdbc.queryForObject("SELECT COUNT(*) FROM training_examples",Integer.class);
        if(count!=null&&count==0){
            // Synthetic fixtures make k-NN demonstrable; they are not a valid bank fraud dataset.
            int[] benign={150,450,750,1250,2200,3700,5800,8200,9200,14500,18000,23000};
            int[] suspicious={46000,55000,63000,75000,89000,101000,138000,172000,240000,310000,400000,800000};
            for(int a:benign) jdbc.update("INSERT INTO training_examples(amount,location,channel,fraudulent,origin) VALUES(?,?,?,?,?)",
                BigDecimal.valueOf(a),"Delhi","MOBILE",false,"SYNTHETIC_DEMO");
            for(int a:suspicious) jdbc.update("INSERT INTO training_examples(amount,location,channel,fraudulent,origin) VALUES(?,?,?,?,?)",
                BigDecimal.valueOf(a),"Mumbai","API",true,"SYNTHETIC_DEMO");
        }
        model.retrain("Demo startup with explicitly labeled synthetic examples");
    }
    private void account(String username,String password,String role){
        Integer count=jdbc.queryForObject("SELECT COUNT(*) FROM app_users WHERE username=?",Integer.class,username);
        if(count==0)jdbc.update("INSERT INTO app_users(username,password_hash,role) VALUES(?,?,?)",username,encoder.encode(password),role);
    }
}
