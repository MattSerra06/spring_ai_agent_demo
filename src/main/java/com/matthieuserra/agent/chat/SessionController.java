package com.matthieuserra.agent.chat;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("${api.prefix}/sessions")
public class SessionController {

    private final ChatSessionService chatSessionService;

    public SessionController(ChatSessionService chatSessionService) {
        this.chatSessionService = chatSessionService;
    }

    @GetMapping
    public List<SessionSummary> listSessions(@RequestParam(defaultValue = "") String query) {
        return chatSessionService.listSessions(query);
    }

    @GetMapping("/{sessionId}")
    public SessionDetails getSession(@PathVariable String sessionId) {
        return chatSessionService.getSession(sessionId);
    }
}
