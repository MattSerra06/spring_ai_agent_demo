package com.matthieuserra.agent.chat;

import io.spring.streamsource.Source;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

import static org.springframework.http.MediaType.TEXT_EVENT_STREAM_VALUE;

@RestController
@RequestMapping("${api.prefix}")
public class ChatController {

    private final ChatService chatService;

    public ChatController(ChatService chatService) {
        this.chatService = chatService;
    }

    @PostMapping("/chat/summaries")
    public List<SessionSummary> getSessionSummaries(@RequestBody List<String> sessionIds) {
        return chatService.getSessionSummaries(sessionIds);
    }

    @GetMapping("/chat/{sessionId}")
    public ResponseEntity<SessionDetails> getSession(@PathVariable String sessionId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(chatService.getSession(sessionId));
    }

    @DeleteMapping("/chat/{sessionId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteSession(@PathVariable String sessionId) {
        chatService.deleteSession(sessionId);
    }

    @PostMapping(value = "/chat", produces = TEXT_EVENT_STREAM_VALUE)
    public Source<ChatEvent> chat(@RequestBody ChatRequest request) {
        return chatService.chat(request);
    }
}
