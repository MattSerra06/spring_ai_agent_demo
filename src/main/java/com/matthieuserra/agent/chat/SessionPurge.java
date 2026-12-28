package com.matthieuserra.agent.chat;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.SchedulingConfigurer;
import org.springframework.scheduling.config.ScheduledTaskRegistrar;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;

@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnBooleanProperty("chat.purge.enabled")
class SessionPurge implements SchedulingConfigurer {

    private static final Logger log = LoggerFactory.getLogger(SessionPurge.class);
    private static final ZoneId PARIS = ZoneId.of("Europe/Paris");
    private final JdbcTemplate jdbc;

    SessionPurge(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void configureTasks(ScheduledTaskRegistrar registrar) {
        registrar.addTriggerTask(() -> purge(LocalDate.now(PARIS)), context -> nextRun(context.getClock().instant()));
        log.info("Daily session purge enabled. Next run at {}", nextRun(Instant.now()).atZone(PARIS));
    }

    static Instant nextRun(Instant now) {
        LocalDate today = now.atZone(PARIS).toLocalDate();
        Instant cutoff = cutoff(today);
        return now.isBefore(cutoff) ? cutoff : cutoff(today.plusDays(1));
    }

    private static Instant cutoff(LocalDate day) {
        // On clock changes, use 03:00 if 02:00 is skipped or the first 02:00 if it repeats.
        return day.atTime(2, 0).atZone(PARIS).toInstant();
    }

    void purge(LocalDate day) {
        LocalDateTime cutoffUtc = LocalDateTime.ofInstant(cutoff(day), ZoneOffset.UTC);
        int deleted = jdbc.update("DELETE FROM AI_SESSION WHERE created_at < ?", cutoffUtc);
        log.info("Deleted {} chat sessions", deleted);
    }
}
