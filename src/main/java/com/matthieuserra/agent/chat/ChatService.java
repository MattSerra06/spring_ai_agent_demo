package com.matthieuserra.agent.chat;

import io.spring.streamsource.Source;

public interface ChatService {

    SessionDetails getSession(String sessionId);

    Source<ChatEvent> chat(ChatRequest request);
}
