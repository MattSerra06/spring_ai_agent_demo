package com.matthieuserra.agent.chat;

import com.matthieuserra.agent.AgentService;
import com.matthieuserra.agent.chat.SessionDetails.SessionMessage;
import io.spring.streamsource.SinkCompleteException;
import io.spring.streamsource.Source;
import io.spring.streamsource.task.SourceTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.agent.AgentEvent;
import org.springframework.ai.agent.AgentRun;
import org.springframework.ai.chat.messages.MessageType;
import org.springframework.ai.session.CreateSessionRequest;
import org.springframework.ai.session.EventFilter;
import org.springframework.ai.session.Session;
import org.springframework.ai.session.SessionService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CancellationException;

@Service
public class ChatServiceImpl implements ChatService {

    private static final Logger log = LoggerFactory.getLogger(ChatServiceImpl.class);
    private static final EventFilter CHAT_MESSAGES = EventFilter.builder()
            .messageTypes(Set.of(MessageType.USER, MessageType.ASSISTANT))
            .excludeSynthetic(true)
            .build();

    private final AgentService agentService;
    private final SessionService sessionService;
    private final ChatEventHandler chatEventHandler;

    public ChatServiceImpl(AgentService agentService, SessionService sessionService, ChatEventHandler chatEventHandler) {
        this.agentService = agentService;
        this.sessionService = sessionService;
        this.chatEventHandler = chatEventHandler;
    }

    @Override
    public List<SessionSummary> getSessionSummaries(List<String> sessionIds) {
        return sessionIds.stream()
                .filter(StringUtils::hasText)
                .distinct()
                .map(sessionService::findById)
                .filter(ChatServiceImpl::isActive)
                .map(session -> new SessionSummary(session.id(), title(session), session.createdAt().toEpochMilli()))
                .toList();
    }

    @Override
    public SessionDetails getSession(String sessionId) {
        Session session = requireActiveSession(sessionId);
        List<SessionMessage> messages = sessionService.getEvents(sessionId, CHAT_MESSAGES).stream()
                .map(event -> new SessionMessage(event.getMessageType().getValue(), event.getMessage().getText()))
                .toList();
        return new SessionDetails(session.id(), title(session), session.createdAt().toEpochMilli(), messages);
    }

    @Override
    public void deleteSession(String sessionId) {
        sessionService.delete(sessionId);
    }

    @Override
    public Source<ChatEvent> chat(ChatRequest request) {
        if (request.message() == null || request.message().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        Session session = request.sessionId() == null
                ? createSession(request.message())
                : requireActiveSession(request.sessionId());

        return SourceTask.<ChatEvent>fromProducer(sink -> {
            sink.send(new ChatEvent.Session(session.id(), title(session)));
            try (AgentRun<String> run = agentService.stream(session.id(), request.message())) {
                Source<AgentEvent> events = run.events();
                while (events.receiveNext()) {
                    chatEventHandler.handle(events.next(), sink);
                }
            } catch (SinkCompleteException | CancellationException cancelled) {
                throw cancelled;
            } catch (RuntimeException error) {
                log.error("Agent execution failed", error);
                chatEventHandler.handleError(error, sink);
                return;
            }
            sink.send(new ChatEvent.Done());
        }).start();
    }

    private Session createSession(String message) {
        return sessionService.create(CreateSessionRequest.builder().metadata("title", firstLine(message)).build());
    }

    private static String firstLine(String message) {
        String title = message.strip().lines().findFirst().orElseThrow();
        if (title.codePointCount(0, title.length()) > 80) {
            title = title.substring(0, title.offsetByCodePoints(0, 79)).stripTrailing() + "…";
        }
        return title;
    }

    private String title(Session session) {
        if (session.metadata().get("title") instanceof String title) {
            return title;
        }
        return sessionService.getEvents(session.id(), CHAT_MESSAGES).stream()
                .filter(event -> event.getMessageType() == MessageType.USER)
                .map(event -> event.getMessage().getText())
                .filter(StringUtils::hasText)
                .findFirst()
                .map(ChatServiceImpl::firstLine)
                .orElse("Untitled chat");
    }

    private static boolean isActive(Session session) {
        return session != null && session.expiresAt() != null && session.expiresAt().isAfter(Instant.now());
    }

    private Session requireActiveSession(String sessionId) {
        Session session = sessionId.isBlank() ? null : sessionService.findById(sessionId);
        if (!isActive(session)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return session;
    }
}
