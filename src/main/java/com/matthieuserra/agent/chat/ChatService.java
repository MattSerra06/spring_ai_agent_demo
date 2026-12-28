package com.matthieuserra.agent.chat;

import io.spring.streamsource.Source;

public interface ChatService {

    Source<ChatEvent> chat(String sessionId, String message);
}
