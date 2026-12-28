package com.matthieuserra.agent.chat;

import com.matthieuserra.agent.chat.ChatEvent.ToolCall;
import io.spring.streamsource.Sink;
import org.springframework.ai.agent.AgentEvent;
import org.springframework.ai.agent.RunEvent;
import org.springframework.ai.agent.model.ModelEvent;
import org.springframework.ai.agent.tools.ToolEvent;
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
            case ModelEvent.ModelFrameEvent(_, ChatModelFrame.TextDelta(String text)) ->
                    sink.send(new ChatEvent.Token(text));
            case ModelEvent.ModelFrameEvent(_, ChatModelFrame.ReasoningDelta(String text, String summary)) ->
                    sink.send(new ChatEvent.Reasoning(text, summary));
            case ToolEvent.ToolCallCompletedEvent call ->
                    sink.send(new ToolCall(call.name(), ToolCall.Status.SUCCESS, call.arguments(), call.result()));
            case ToolEvent.ToolCallFailedEvent call ->
                    sink.send(new ToolCall(call.name(), ToolCall.Status.FAILURE, call.arguments(), call.error().getMessage()));
            case RunEvent.RunFailedEvent failure -> throw failure.error();
            default -> {}
        }
    }

    void handleError(Throwable error, Sink<ChatEvent> sink) throws IOException, InterruptedException {
        HttpStatus status = errorStatus(error);
        sink.send(new ChatEvent.Error(status.value(), status.getReasonPhrase()));
    }

    private HttpStatus errorStatus(Throwable error) {
        HttpStatus fallback = HttpStatus.INTERNAL_SERVER_ERROR;
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof TimeoutException || cause instanceof SocketTimeoutException
                    || cause instanceof HttpTimeoutException) {
                return HttpStatus.GATEWAY_TIMEOUT;
            }
            if (cause instanceof RestClientResponseException response) {
                HttpStatus upstreamStatus = HttpStatus.resolve(response.getStatusCode().value());
                return switch (upstreamStatus) {
                    case TOO_MANY_REQUESTS, SERVICE_UNAVAILABLE, GATEWAY_TIMEOUT -> upstreamStatus;
                    case null, default -> HttpStatus.BAD_GATEWAY;
                };
            }
            if (cause instanceof TransientAiException) fallback = HttpStatus.SERVICE_UNAVAILABLE;
            if (cause instanceof NonTransientAiException) fallback = HttpStatus.BAD_GATEWAY;
        }
        return fallback;
    }
}
