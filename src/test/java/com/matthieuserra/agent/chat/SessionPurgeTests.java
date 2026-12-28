package com.matthieuserra.agent.chat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabase;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseBuilder;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseType;

import java.time.Instant;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

class SessionPurgeTests {

    @ParameterizedTest
    @CsvSource({
            "2027-01-10T00:59:59Z, 2027-01-10T01:00:00Z",
            "2027-07-10T00:00:00Z, 2027-07-11T00:00:00Z",
            "2027-03-28T00:59:59Z, 2027-03-28T01:00:00Z",
            "2027-10-30T23:59:59Z, 2027-10-31T00:00:00Z",
            "2027-10-31T00:00:00Z, 2027-11-01T01:00:00Z"
    })
    void runsOncePerParisDay(Instant now, Instant expected) {
        assertThat(SessionPurge.nextRun(now)).isEqualTo(expected);
    }

    @Test
    void deletesSessionsAndTheirDataOnlyBeforeTheParisCutoff() {
        EmbeddedDatabase database = new EmbeddedDatabaseBuilder().generateUniqueName(true)
                .setType(EmbeddedDatabaseType.H2)
                .addScript("classpath:org/springframework/ai/session/jdbc/schema-h2.sql")
                .build();
        try {
            JdbcTemplate jdbc = new JdbcTemplate(database);
            jdbc.update("""
                    INSERT INTO AI_SESSION (id, created_at, metadata) VALUES
                    ('old', '2027-01-10 00:59:59', '{}'), ('new', '2027-01-10 01:00:00', '{}')
                    """);
            jdbc.update("INSERT INTO AI_SESSION_INDEX VALUES ('old', 'principalName', 'test')");
            jdbc.update("""
                    INSERT INTO AI_SESSION_EVENT (id, session_id, timestamp, payload, metadata)
                    VALUES ('event', 'old', '2027-01-10 00:59:59', '{}', '{}')
                    """);

            new SessionPurge(jdbc).purge(LocalDate.of(2027, 1, 10));

            assertThat(jdbc.queryForList("SELECT id FROM AI_SESSION", String.class)).containsExactly("new");
            assertThat(jdbc.queryForList("SELECT * FROM AI_SESSION_EVENT")).isEmpty();
            assertThat(jdbc.queryForList("SELECT * FROM AI_SESSION_INDEX")).isEmpty();
        } finally {
            database.shutdown();
        }
    }
}
