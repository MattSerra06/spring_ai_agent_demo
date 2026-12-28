package com.matthieuserra.agent.chat;

import io.spring.streamsource.Sink;
import org.springframework.ai.agent.AgentEvent;
import org.springframework.ai.agent.RunEvent;
import org.springframework.ai.agent.model.ModelEvent;
import org.springframework.ai.chat.model.frame.ChatModelFrame;
import org.springframework.ai.retry.NonTransientAiException;
import org.springframework.ai.retry.TransientAiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientResponseException;

import java.io.IOException;
import java.net.SocketTimeoutException;
import java.net.http.HttpTimeoutException;
import java.util.concurrent.TimeoutException;

@Component
public class ChatEventHandler {

    void handle(AgentEvent event, Sink<ChatEvent> sink) throws IOException, InterruptedException {
        switch (event) {
            case ModelEvent.ModelFrameEvent(_, ChatModelFrame.TextDelta(var text)) ->
                    sink.send(new ChatEvent.Token(text));
            case ModelEvent.ModelFrameEvent(_, ChatModelFrame.ReasoningDelta(var text, String summary)) ->
                    sink.send(new ChatEvent.Reasoning(text, summary));
            case RunEvent.RunFailedEvent failure -> throw failure.error();
            default -> {}
        }
    }

    void handleError(Throwable error, Sink<ChatEvent> sink) throws IOException, InterruptedException {
        sink.send(mapError(error));
    }

    private ChatEvent.Error mapError(Throwable error) {
        var status = HttpStatus.INTERNAL_SERVER_ERROR;
        for (var cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof TimeoutException || cause instanceof SocketTimeoutException
                    || cause instanceof HttpTimeoutException) {
                status = HttpStatus.GATEWAY_TIMEOUT;
                break;
            }
            if (cause instanceof RestClientResponseException response) {
                var upstream = HttpStatus.resolve(response.getStatusCode().value());
                status = switch (upstream) {
                    case TOO_MANY_REQUESTS, SERVICE_UNAVAILABLE, GATEWAY_TIMEOUT -> upstream;
                    case null, default -> HttpStatus.BAD_GATEWAY;
                };
                break;
            }
            if (cause instanceof TransientAiException) status = HttpStatus.SERVICE_UNAVAILABLE;
            if (cause instanceof NonTransientAiException) status = HttpStatus.BAD_GATEWAY;
        }
        return new ChatEvent.Error(status.value(), status.getReasonPhrase());
    }
}
