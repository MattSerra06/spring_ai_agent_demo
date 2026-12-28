package com.matthieuserra.agent.chat;

import io.spring.streamsource.Source;

import java.util.List;

public interface ChatService {

    List<SessionSummary> getSessionSummaries(List<String> sessionIds);

    SessionDetails getSession(String sessionId);

    void deleteSession(String sessionId);

    Source<ChatEvent> chat(ChatRequest request);
}
