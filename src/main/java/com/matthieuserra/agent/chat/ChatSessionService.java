package com.matthieuserra.agent.chat;

import org.springframework.ai.session.Session;

public interface ChatSessionService {

    SessionDetails getSession(String sessionId);

    Session startOrResume(ChatRequest request);
}
