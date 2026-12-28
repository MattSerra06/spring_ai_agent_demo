package com.matthieuserra.agent.chat;

import io.spring.streamsource.flow.FlowSourceAdapter;
import org.springframework.ai.session.Session;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.concurrent.Flow;

import static org.springframework.http.MediaType.TEXT_EVENT_STREAM_VALUE;

@RestController
@RequestMapping("${api.prefix}/chat")
public class ChatController {

    private final ChatService chatService;
    private final ChatSessionService chatSessionService;

    public ChatController(ChatService chatService, ChatSessionService chatSessionService) {
        this.chatService = chatService;
        this.chatSessionService = chatSessionService;
    }

    @PostMapping(produces = TEXT_EVENT_STREAM_VALUE)
    public Flow.Publisher<ChatEvent> chat(@RequestBody ChatRequest request) {
        Session session = chatSessionService.startOrResume(request);
        return FlowSourceAdapter.toPublisher(chatService.chat(session.id(), request.message()));
    }
}
