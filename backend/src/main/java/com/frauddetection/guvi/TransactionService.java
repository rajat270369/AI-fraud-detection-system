package com.fraudx.guvi;

import java.math.BigDecimal;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TransactionService {
    private final DetectionRepository repository;
    private final KnnModel model;
    public TransactionService(DetectionRepository repository,KnnModel model){
        this.repository=repository;this.model=model;
    }
    public record TransactionRequest(BigDecimal amount,String location,String channel,String recipient){}

    @Transactional
    public Map<String,Object> submit(String username,TransactionRequest input){
        if(input==null || input.amount()==null || input.amount().signum()<=0)
            throw new IllegalArgumentException("Transaction amount must be greater than zero");
        if(input.amount().compareTo(new BigDecimal("999999999999.99"))>0)
            throw new IllegalArgumentException("Amount exceeds demo transaction limit");
        String channel=input.channel()==null?"WEB":input.channel().strip().toUpperCase();
        if(!java.util.List.of("WEB","MOBILE","API","ATM").contains(channel))
            throw new IllegalArgumentException("Channel must be WEB, MOBILE, API, or ATM");
        String recipient=input.recipient()==null?"":input.recipient().strip();
        if(recipient.isEmpty()||recipient.length()>80)throw new IllegalArgumentException("A valid recipient is required");
        String location=input.location()==null?"":input.location().strip();
        if(location.length()>100)throw new IllegalArgumentException("Location is too long");
        DetectionRepository.Settings settings=repository.settings();
        boolean modelReady=settings.mlEnabled()&&model.ready();
        double mlScore=modelReady?model.fraudProbability(input.amount().doubleValue(),location,channel):0;
        // Heuristics supply a cold-start fallback and hard safety rules.
        double amountSignal=Math.min(1,input.amount().doubleValue()/settings.highAmount().doubleValue());
        double score=modelReady?Math.min(1,0.85*mlScore+0.15*amountSignal):0.35*amountSignal;
        String risk,reason;
        if(location.isBlank()) {risk="REVIEW";reason="Missing location requires manual review";}
        else if(input.amount().compareTo(settings.highAmount())>=0) {
            risk="HIGH RISK";reason="Transaction exceeds configured high-value threshold";
        } else if(modelReady&&score>=settings.highProbability()) {
            risk="HIGH RISK";reason="Pattern is similar to labeled fraudulent examples";
        } else if(modelReady&&score>=settings.reviewProbability()) {
            risk="REVIEW";reason="Anomaly model recommends further investigation";
        } else {risk="LOW RISK";reason=modelReady?"No high-confidence fraud pattern found":"Rule checks passed; model not yet trained";}
        long id=repository.createTransaction(repository.userId(username),input.amount(),location,channel,
            recipient,risk,score,reason,modelReady?model.version():"rules-only");
        if(!risk.equals("LOW RISK"))repository.createAlert(id,risk+": "+reason);
        return Map.of("id",id,"risk",risk,"riskScore",Math.round(score*100),
            "reason",reason,"model",modelReady?model.version():"rules-only");
    }
}
