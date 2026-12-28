package com.matthieuserra.agent.chat;

import io.spring.streamsource.Source;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.ai.agent.AgentRun;
import org.springframework.ai.agent.ExecutionPipeline;
import org.springframework.ai.agent.RunIdentification;
import org.springframework.ai.session.DefaultSessionService;
import org.springframework.ai.session.InMemorySessionRepository;
import org.springframework.ai.session.SessionService;

import java.util.concurrent.TimeoutException;

import static org.assertj.core.api.Assertions.assertThat;

class ChatErrorTests {

    private final SessionService sessionService = DefaultSessionService.builder()
            .sessionRepository(InMemorySessionRepository.builder().build())
            .build();

    @Test
    @Timeout(5)
    void sendsOnlyOneTerminalError() throws Exception {
        ChatService chatService = new ChatServiceImpl((sessionId, message) -> {
            throw new RuntimeException(new TimeoutException("private details"));
        }, sessionService, new ChatEventHandler());

        assertSingleTerminalError(chatService, new ChatEvent.Error(504, "Gateway Timeout"));
    }

    @Test
    @Timeout(5)
    void failedRunHidesInternalDetailsAndSkipsDone() throws Exception {
        ChatService chatService = new ChatServiceImpl((sessionId, message) -> AgentRun.start(
                RunIdentification.forSession(sessionId), false, ExecutionPipeline.builder().build(),
                (pipeline, streaming) -> {
                    throw new IllegalStateException("private details");
                }), sessionService, new ChatEventHandler());

        assertSingleTerminalError(chatService, new ChatEvent.Error(500, "Internal Server Error"));
    }

    private static void assertSingleTerminalError(ChatService chatService, ChatEvent.Error expectedError) throws Exception {
        try (Source<ChatEvent> source = chatService.chat(new ChatRequest("Hello", null))) {
            assertThat(source.receiveNext()).isTrue();
            assertThat(source.next()).isInstanceOf(ChatEvent.Session.class);
            assertThat(source.receiveNext()).isTrue();
            assertThat(source.next()).isEqualTo(expectedError);
            assertThat(source.receiveNext()).isFalse();
        }
    }
}
