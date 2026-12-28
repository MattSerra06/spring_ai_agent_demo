package com.matthieuserra.agent.chat;

import io.spring.streamsource.flow.FlowSourceAdapter;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.concurrent.Flow;

import static org.springframework.http.MediaType.TEXT_EVENT_STREAM_VALUE;

@RestController
@RequestMapping("${api.prefix}")
public class ChatController {

    private final ChatService chatService;

    public ChatController(ChatService chatService) {
        this.chatService = chatService;
    }

    // Keep the previous URL working for tabs opened before the route changed.
    @GetMapping({"/chat/{sessionId}", "/sessions/{sessionId}"})
    public ResponseEntity<SessionDetails> getSession(@PathVariable String sessionId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(chatService.getSession(sessionId));
    }

    @PostMapping(value = "/chat", produces = TEXT_EVENT_STREAM_VALUE)
    public Flow.Publisher<ChatEvent> chat(@RequestBody ChatRequest request) {
        return FlowSourceAdapter.toPublisher(chatService.chat(request));
    }
}
