package com.matthieuserra.agent.chat;

import com.matthieuserra.agent.chat.SessionDetails.SessionMessage;
import org.springframework.ai.chat.messages.MessageType;
import org.springframework.ai.session.CreateSessionRequest;
import org.springframework.ai.session.EventFilter;
import org.springframework.ai.session.EventQuery;
import org.springframework.ai.session.Session;
import org.springframework.ai.session.SessionAttributes;
import org.springframework.ai.session.SessionService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;

import static org.springframework.ai.session.SessionAttributes.PRINCIPAL_NAME;

@Service
public class ChatSessionServiceImpl implements ChatSessionService {

    private static final Duration USER_LIFETIME = Duration.ofDays(30);
    private static final String TITLE = "title";
    private static final int MAX_TITLE_LENGTH = 100;
    private static final EventFilter CHAT_MESSAGES = EventFilter.builder()
            .messageTypes(Set.of(MessageType.USER, MessageType.ASSISTANT))
            .excludeSynthetic(true)
            .build();

    private final SessionService sessionService;
    private final AnonymousUser currentUser;

    public ChatSessionServiceImpl(SessionService sessionService, AnonymousUser currentUser) {
        this.sessionService = sessionService;
        this.currentUser = currentUser;
    }

    @Override
    public List<SessionSummary> listSessions(String query) {
        EventQuery search = query.isBlank() ? null : questionSearch(query);
        List<Session> sessions = activeSessions();
        if (sessions.isEmpty()) return List.of();

        currentUser.reportExpiry(sessions.getFirst().expiresAt());
        return sessions.reversed().stream()
                .filter(session -> search == null || !sessionService.searchEvents(session.id(), search).isEmpty())
                .map(session -> new SessionSummary(session.id(), (String) session.metadata().get(TITLE),
                        session.createdAt().toEpochMilli()))
                .toList();
    }

    @Override
    public SessionDetails getSession(String sessionId) {
        Session session = requireOwnedSession(sessionId);
        List<SessionMessage> messages = sessionService.getEvents(session.id(), CHAT_MESSAGES).stream()
                .map(event -> new SessionMessage(event.getMessageType().getValue(), event.getMessage().getText()))
                .toList();
        return new SessionDetails(session.id(), messages);
    }

    @Override
    public Session startOrResume(ChatRequest request) {
        if (request.message() == null || request.message().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        if (request.sessionId() != null) {
            return requireOwnedSession(request.sessionId());
        }

        List<Session> sessions = activeSessions();
        String ownerId;
        Duration lifetime;
        if (sessions.isEmpty()) {
            lifetime = USER_LIFETIME;
            ownerId = currentUser.issueCookie(lifetime);
        } else {
            // A new chat inherits the original cookie's deadline.
            ownerId = currentUser.id();
            lifetime = Duration.between(Instant.now(), sessions.getFirst().expiresAt());
        }

        Session session = sessionService.create(CreateSessionRequest.builder()
                .metadata(PRINCIPAL_NAME, ownerId)
                .metadata(TITLE, sessionTitle(request.message()))
                .timeToLive(lifetime)
                .build());
        currentUser.reportExpiry(session.expiresAt());
        return session;
    }

    private String sessionTitle(String firstMessage) {
        int[] codePoints = firstMessage.codePoints().limit(MAX_TITLE_LENGTH).toArray();
        return new String(codePoints, 0, codePoints.length);
    }

    private List<Session> activeSessions() {
        if (currentUser.id() == null) return List.of();
        return sessionService.findByMetadata(PRINCIPAL_NAME, currentUser.id()).stream()
                .filter(this::isActive)
                .toList();
    }

    private boolean isActive(Session session) {
        return session.expiresAt() != null && session.expiresAt().isAfter(Instant.now());
    }

    private Session requireOwnedSession(String sessionId) {
        if (currentUser.id() == null || sessionId.isBlank()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        Session session = sessionService.findById(sessionId);
        if (session == null || !isActive(session) || !currentUser.id().equals(SessionAttributes.principalName(session))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return session;
    }

    private EventQuery questionSearch(String query) {
        if (query.length() > EventQuery.MAX_KEYWORD_LENGTH || query.indexOf('\0') >= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        return EventQuery.builder()
                .keywords(query)
                .messageTypes(Set.of(MessageType.USER))
                .pageSize(1)
                .build();
    }
}
