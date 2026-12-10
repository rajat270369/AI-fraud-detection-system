package com.fraudx.guvi;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/** Small transparent k-NN baseline; useful for demonstrating retraining, not bank-grade fraud scoring. */
@Service
public class KnnModel {
    private final DetectionRepository repo;
    private volatile List<DetectionRepository.Example> training = List.of();
    private volatile long version = 0L;

    public KnnModel(DetectionRepository repo) { this.repo = repo; }

    public synchronized Map<String,Object> retrain(String reason) {
        List<DetectionRepository.Example> samples = repo.trainingExamples();
        long positive = samples.stream().filter(DetectionRepository.Example::fraudulent).count();
        if(samples.size() < 10 || positive < 3 || samples.size()-positive < 3)
            throw new IllegalArgumentException("At least 10 labeled examples, including 3 of each class, are required");
        // Publish the completed snapshot atomically so concurrent inference is consistent.
        this.training = List.copyOf(samples);
        this.version = repo.registerModel(samples.size(),reason);
        return details();
    }

    public boolean ready() { return !training.isEmpty(); }
    public String version() { return ready() ? "knn-"+version : "rules-only"; }
    public Map<String,Object> details() {
        long fraud = training.stream().filter(DetectionRepository.Example::fraudulent).count();
        return Map.of("algorithm","5-nearest-neighbors", "version",version(),
            "trained",ready(),"trainingSamples",training.size(),"fraudSamples",fraud,
            "note","Demo baseline trained on explicitly labeled records; no validated predictive accuracy is claimed");
    }
    public double fraudProbability(double amount,String location,String channel) {
        List<DetectionRepository.Example> snapshot = training;
        if(snapshot.isEmpty()) return 0;
        // Log(amount) handles the large scale difference between ₹50 and ₹500,000.
        double x=Math.log1p(amount);
        record Neighbor(double distance, boolean fraud) {}
        List<Neighbor> nearest = snapshot.stream().map(e -> {
            double amountDistance=Math.abs(x-Math.log1p(e.amount()))/15.0;
            double locationPenalty=equalsIgnoreCase(location,e.location())?0.0:0.15;
            double channelPenalty=equalsIgnoreCase(channel,e.channel())?0.0:0.08;
            return new Neighbor(amountDistance+locationPenalty+channelPenalty,e.fraudulent());
        }).sorted(Comparator.comparingDouble(Neighbor::distance)).limit(5).toList();
        double total=0, risk=0;
        for(Neighbor n:nearest){
            double weight=1/(0.05+n.distance());
            total+=weight;
            if(n.fraud())risk+=weight;
        }
        return total==0?0:risk/total;
    }
    private static boolean equalsIgnoreCase(String a,String b) {
        return a!=null && b!=null && a.equalsIgnoreCase(b);
    }
}
