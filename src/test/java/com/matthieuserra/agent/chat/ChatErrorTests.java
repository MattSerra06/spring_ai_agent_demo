package com.matthieuserra.agent.chat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.ai.agent.AgentRun;
import org.springframework.ai.agent.ExecutionPipeline;
import org.springframework.ai.agent.RunIdentification;

import java.util.concurrent.TimeoutException;

import static org.assertj.core.api.Assertions.assertThat;

class ChatErrorTests {

    @Test
    @Timeout(5)
    void sendsOnlyOneTerminalError() throws Exception {
        var service = new ChatServiceImpl((id, request) -> {
            throw new RuntimeException(new TimeoutException("private details"));
        }, new ChatEventHandler());

        try (var source = service.chat("test", "Hello")) {
            assertThat(source.receiveNext()).isTrue();
            assertThat(source.next()).isEqualTo(new ChatEvent.Session("test"));
            assertThat(source.receiveNext()).isTrue();
            assertThat(source.next()).isEqualTo(new ChatEvent.Error(504, "Gateway Timeout"));
            assertThat(source.receiveNext()).isFalse();
        }
    }

    @Test
    @Timeout(5)
    void failedRunHidesInternalDetailsAndSkipsDone() throws Exception {
        var service = new ChatServiceImpl((id, message) -> AgentRun.start(
                RunIdentification.forSession(id), false, ExecutionPipeline.builder().build(),
                (pipeline, streaming) -> {
                    throw new IllegalStateException("private details");
                }), new ChatEventHandler());

        try (var source = service.chat("test", "Hello")) {
            assertThat(source.receiveNext()).isTrue();
            assertThat(source.next()).isEqualTo(new ChatEvent.Session("test"));
            assertThat(source.receiveNext()).isTrue();
            assertThat(source.next()).isEqualTo(new ChatEvent.Error(500, "Internal Server Error"));
            assertThat(source.receiveNext()).isFalse();
        }
    }
}
