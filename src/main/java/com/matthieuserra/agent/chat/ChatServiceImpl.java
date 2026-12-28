package com.matthieuserra.agent.chat;

import com.matthieuserra.agent.AgentService;
import io.spring.streamsource.SinkCompleteException;
import io.spring.streamsource.Source;
import io.spring.streamsource.task.SourceTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.agent.AgentEvent;
import org.springframework.ai.agent.AgentRun;
import org.springframework.stereotype.Service;

import java.util.concurrent.CancellationException;

@Service
public class ChatServiceImpl implements ChatService {

    private static final Logger log = LoggerFactory.getLogger(ChatServiceImpl.class);

    private final AgentService agentService;
    private final ChatEventHandler chatEventHandler;

    public ChatServiceImpl(AgentService agentService, ChatEventHandler chatEventHandler) {
        this.agentService = agentService;
        this.chatEventHandler = chatEventHandler;
    }

    @Override
    public Source<ChatEvent> chat(String sessionId, String message) {
        return SourceTask.<ChatEvent>fromProducer(sink -> {
            sink.send(new ChatEvent.Session(sessionId));
            try (AgentRun<String> run = agentService.stream(sessionId, message)) {
                Source<AgentEvent> events = run.events();
                while (events.receiveNext()) {
                    chatEventHandler.handle(events.next(), sink);
                }
            } catch (SinkCompleteException | CancellationException cancelled) {
                throw cancelled;
            } catch (RuntimeException error) {
                log.error("Agent execution failed", error);
                chatEventHandler.handleError(error, sink);
                return;
            }
            sink.send(new ChatEvent.Done());
        }).start();
    }
}
