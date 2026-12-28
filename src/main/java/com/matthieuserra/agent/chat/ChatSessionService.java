package com.matthieuserra.agent.chat;

import org.springframework.ai.session.Session;

import java.util.List;

public interface ChatSessionService {

    List<SessionSummary> listSessions(String query);

    SessionDetails getSession(String sessionId);

    Session startOrResume(ChatRequest request);
}
