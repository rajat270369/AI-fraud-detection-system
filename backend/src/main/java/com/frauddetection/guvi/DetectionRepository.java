package com.fraudx.guvi;

import java.math.BigDecimal;
import java.sql.PreparedStatement;
import java.util.List;
import java.util.Locale;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class DetectionRepository {
    private final JdbcTemplate jdbc;
    public DetectionRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record Settings(BigDecimal highAmount, double reviewProbability, double highProbability, boolean mlEnabled) {}
    public Settings settings() {
        return jdbc.queryForObject("SELECT * FROM detection_settings WHERE id=1", (rs, n) ->
            new Settings(rs.getBigDecimal("high_amount"), rs.getDouble("review_probability"),
                rs.getDouble("high_probability"), rs.getBoolean("ml_enabled")));
    }
    public void updateSettings(Settings settings) {
        jdbc.update("UPDATE detection_settings SET high_amount=?,review_probability=?,high_probability=?,ml_enabled=? WHERE id=1",
            settings.highAmount(),settings.reviewProbability(),settings.highProbability(),settings.mlEnabled());
    }
    public long userId(String username) {
        return jdbc.queryForObject("SELECT id FROM app_users WHERE username=?", Long.class, username);
    }
    public long createTransaction(long userId, BigDecimal amount, String location, String channel,
                                  String recipient, String risk, double probability, String reason, String modelVersion) {
        GeneratedKeyHolder key = new GeneratedKeyHolder();
        jdbc.update(conn -> {
            PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO transactions(user_id,amount,location,channel,recipient,risk,probability,explanation,model_version) VALUES(?,?,?,?,?,?,?,?,?)",
                new String[]{"id"});
            ps.setLong(1,userId); ps.setBigDecimal(2,amount); ps.setString(3,location);
            ps.setString(4,channel); ps.setString(5,recipient); ps.setString(6,risk);
            ps.setDouble(7,probability); ps.setString(8,reason); ps.setString(9,modelVersion);
            return ps;
        }, key);
        return key.getKey().longValue();
    }
    public void createAlert(long transactionId, String message) {
        jdbc.update("INSERT INTO alerts(transaction_id,message,state) VALUES(?,?,'OPEN')", transactionId,message);
    }
    public List<Map<String,Object>> userTransactions(String username) {
        return normalize(jdbc.queryForList("SELECT t.* FROM transactions t JOIN app_users u ON u.id=t.user_id WHERE u.username=? ORDER BY t.id DESC LIMIT 100",username));
    }
    public List<Map<String,Object>> allTransactions() {
        return normalize(jdbc.queryForList("SELECT t.*,u.username FROM transactions t JOIN app_users u ON u.id=t.user_id ORDER BY t.id DESC LIMIT 200"));
    }
    public List<Map<String,Object>> userAlerts(String username) {
        return normalize(jdbc.queryForList("SELECT a.*,t.risk,t.amount FROM alerts a JOIN transactions t ON a.transaction_id=t.id JOIN app_users u ON t.user_id=u.id WHERE u.username=? ORDER BY a.id DESC LIMIT 100", username));
    }
    public List<Map<String,Object>> allAlerts() {
        return normalize(jdbc.queryForList("SELECT a.*,u.username,t.risk,t.amount FROM alerts a JOIN transactions t ON a.transaction_id=t.id JOIN app_users u ON t.user_id=u.id ORDER BY a.id DESC LIMIT 200"));
    }
    public Map<String,Object> alertWithTransaction(long alertId) {
        return normalize(List.of(jdbc.queryForMap("SELECT a.id,t.amount,t.location,t.channel,t.id AS transaction_id FROM alerts a JOIN transactions t ON t.id=a.transaction_id WHERE a.id=?",alertId))).get(0);
    }
    public void resolveAlert(long id, boolean fraudulent) {
        int changed = jdbc.update("UPDATE alerts SET state='REVIEWED',resolution=? WHERE id=? AND state='OPEN'",
            fraudulent ? "CONFIRMED_FRAUD" : "FALSE_POSITIVE",id);
        if(changed!=1) throw new IllegalArgumentException("Alert not found or already reviewed");
    }
    public void addTrainingExample(BigDecimal amount,String location,String channel,boolean fraudulent,String origin) {
        jdbc.update("INSERT INTO training_examples(amount,location,channel,fraudulent,origin) VALUES(?,?,?,?,?)",
            amount,location,channel,fraudulent,origin);
    }
    public record Example(double amount,String location,String channel,boolean fraudulent) {}
    public List<Example> trainingExamples() {
        return jdbc.query("SELECT amount,location,channel,fraudulent FROM training_examples",
            (rs, n) -> new Example(rs.getDouble(1),rs.getString(2),rs.getString(3),rs.getBoolean(4)));
    }
    public long registerModel(int sampleCount,String notes) {
        GeneratedKeyHolder key = new GeneratedKeyHolder();
        jdbc.update(conn -> {
            PreparedStatement ps = conn.prepareStatement("INSERT INTO model_revisions(sample_count,algorithm,notes) VALUES(?,'KNN-5',?)",new String[]{"id"});
            ps.setInt(1,sampleCount); ps.setString(2,notes); return ps;
        },key);
        return key.getKey().longValue();
    }
    // Stable response keys across H2 (uppercase identifiers) and PostgreSQL (lowercase identifiers).
    private static List<Map<String,Object>> normalize(List<Map<String,Object>> rows) {
        return rows.stream().map(row -> {
            Map<String,Object> result=new LinkedHashMap<>();
            row.forEach((key,val) -> result.put(key.toUpperCase(Locale.ROOT),val));
            return result;
        }).toList();
    }
    public Map<String,Object> stats() {
        return Map.of(
            "transactions",jdbc.queryForObject("SELECT COUNT(*) FROM transactions",Long.class),
            "highRisk",jdbc.queryForObject("SELECT COUNT(*) FROM transactions WHERE risk='HIGH RISK'",Long.class),
            "reviews",jdbc.queryForObject("SELECT COUNT(*) FROM transactions WHERE risk='REVIEW'",Long.class),
            "openAlerts",jdbc.queryForObject("SELECT COUNT(*) FROM alerts WHERE state='OPEN'",Long.class)
        );
    }
}
