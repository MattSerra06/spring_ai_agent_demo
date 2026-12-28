package com.matthieuserra.agent.chat;

import com.matthieuserra.agent.chat.SessionDetails.SessionMessage;
import org.springframework.ai.chat.messages.MessageType;
import org.springframework.ai.session.CreateSessionRequest;
import org.springframework.ai.session.EventFilter;
import org.springframework.ai.session.Session;
import org.springframework.ai.session.SessionService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Set;

@Service
public class ChatSessionServiceImpl implements ChatSessionService {

    private static final EventFilter CHAT_MESSAGES = EventFilter.builder()
            .messageTypes(Set.of(MessageType.USER, MessageType.ASSISTANT))
            .excludeSynthetic(true)
            .build();

    private final SessionService sessionService;

    public ChatSessionServiceImpl(SessionService sessionService) {
        this.sessionService = sessionService;
    }

    @Override
    public SessionDetails getSession(String sessionId) {
        Session session = requireActiveSession(sessionId);
        List<SessionMessage> messages = sessionService.getEvents(session.id(), CHAT_MESSAGES).stream()
                .map(event -> new SessionMessage(event.getMessageType().getValue(), event.getMessage().getText()))
                .toList();
        return new SessionDetails(session.id(), session.createdAt().toEpochMilli(), messages);
    }

    @Override
    public Session startOrResume(ChatRequest request) {
        if (request.message() == null || request.message().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        if (request.sessionId() == null) {
            return sessionService.create(CreateSessionRequest.builder().build());
        }
        return requireActiveSession(request.sessionId());
    }

    private Session requireActiveSession(String sessionId) {
        Session session = sessionId.isBlank() ? null : sessionService.findById(sessionId);
        if (session == null || session.expiresAt() == null || !session.expiresAt().isAfter(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return session;
    }
}
