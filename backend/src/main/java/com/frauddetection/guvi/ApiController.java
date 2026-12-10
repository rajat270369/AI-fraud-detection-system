package com.fraudx.guvi;

import java.math.BigDecimal;
import java.security.Principal;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class ApiController {
    private final TransactionService transactions;
    private final DetectionRepository repository;
    private final KnnModel model;
    private final JdbcTemplate jdbc;
    public ApiController(TransactionService transactions,DetectionRepository repository,KnnModel model,JdbcTemplate jdbc){
        this.transactions=transactions;this.repository=repository;this.model=model;this.jdbc=jdbc;
    }
    @GetMapping("/health") public Map<String,Object> health(){
        return Map.of("status","UP","database",jdbc.queryForObject("SELECT 1",Integer.class)==1?"CONNECTED":"ERROR");
    }
    @GetMapping("/me") public Map<String,Object> me(Authentication auth){
        return Map.of("username",auth.getName(),"role",auth.getAuthorities().iterator().next().getAuthority().replace("ROLE_",""));
    }
    @PostMapping("/transactions") @ResponseStatus(HttpStatus.CREATED)
    public Map<String,Object> transact(Principal user,@RequestBody TransactionService.TransactionRequest req){
        return transactions.submit(user.getName(),req);
    }
    @GetMapping("/transactions") public List<Map<String,Object>> myTransactions(Principal user){
        return repository.userTransactions(user.getName());
    }
    @GetMapping("/alerts") public List<Map<String,Object>> myAlerts(Principal user){
        return repository.userAlerts(user.getName());
    }
    @GetMapping("/admin/transactions") public List<Map<String,Object>> allTransactions(){return repository.allTransactions();}
    @GetMapping("/admin/alerts") public List<Map<String,Object>> allAlerts(){return repository.allAlerts();}
    @GetMapping("/admin/stats") public Map<String,Object> stats(){return repository.stats();}
    @GetMapping("/admin/model") public Map<String,Object> modelDetails(){return model.details();}
    @PostMapping("/admin/model/retrain") public Map<String,Object> retrain(){return model.retrain("Admin-triggered retraining");}
    @GetMapping("/admin/settings") public DetectionRepository.Settings settings(){return repository.settings();}
    @PutMapping("/admin/settings") public DetectionRepository.Settings update(@RequestBody DetectionRepository.Settings next){
        if(next.highAmount()==null||next.highAmount().compareTo(new BigDecimal("1"))<0||
           !Double.isFinite(next.reviewProbability())||!Double.isFinite(next.highProbability())||
           next.reviewProbability()<0||next.highProbability()>1||next.reviewProbability()>=next.highProbability())
            throw new IllegalArgumentException("Invalid thresholds: high amount >= 1, 0 <= review < high <= 1 required");
        repository.updateSettings(next);
        return repository.settings();
    }
    public record Resolution(boolean fraudulent){}
    @Transactional @PostMapping("/admin/alerts/{id}/review")
    public Map<String,Object> review(@PathVariable long id,@RequestBody Resolution feedback){
        Map<String,Object> transaction=repository.alertWithTransaction(id);
        repository.resolveAlert(id,feedback.fraudulent());
        repository.addTrainingExample((BigDecimal)transaction.get("AMOUNT"),
            transaction.get("LOCATION")==null?"":String.valueOf(transaction.get("LOCATION")),String.valueOf(transaction.get("CHANNEL")),
            feedback.fraudulent(),"ADMIN_FEEDBACK");
        return Map.of("alertId",id,"state","REVIEWED", "fraudulent",feedback.fraudulent(),
            "message","Feedback stored. Retrain the model to apply it.");
    }
    @ExceptionHandler(IllegalArgumentException.class) @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Map<String,Object> invalid(IllegalArgumentException e){return Map.of("error",e.getMessage());}
    @ExceptionHandler(org.springframework.dao.EmptyResultDataAccessException.class) @ResponseStatus(HttpStatus.NOT_FOUND)
    public Map<String,Object> notFound(Exception e){return Map.of("error","Record not found");}
}
