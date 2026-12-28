package com.matthieuserra.agent.chat;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.matthieuserra.agent.chat.ChatEvent.ToolCall;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.ToolResponseMessage;
import org.springframework.ai.chat.messages.part.ToolResultPart;
import org.springframework.ai.session.Session;
import org.springframework.ai.session.SessionEvent;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public record SessionDetails(String id, long createdAt, List<SessionMessage> messages) {

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record SessionMessage(String role, String text, ToolCall toolCall) {}

    static SessionDetails from(Session session, List<SessionEvent> events) {
        List<SessionMessage> messages = new ArrayList<>();
        Map<String, String> inputs = new HashMap<>();
        for (SessionEvent event : events) {
            Message message = event.getMessage();
            if (message instanceof AssistantMessage assistant) {
                assistant.getToolCalls().forEach(call -> inputs.put(call.id(), call.arguments()));
            }
            String role = event.getMessageType().getValue();
            if (message instanceof ToolResponseMessage tools) {
                for (ToolResultPart result : tools.getResults()) {
                    messages.add(new SessionMessage(role, null, toolCall(result, inputs.remove(result.id()))));
                }
            } else if (message.getText() != null && !message.getText().isBlank()) {
                messages.add(new SessionMessage(role, message.getText(), null));
            }
        }
        return new SessionDetails(session.id(), session.createdAt().toEpochMilli(), messages);
    }

    private static ToolCall toolCall(ToolResultPart result, String input) {
        String output = result.toToolResponse().responseData();
        // Spring AI's MCP client returns an isError response as plain text in the session.
        ToolCall.Status status = result.isError() || output.startsWith("Error calling tool: ")
                ? ToolCall.Status.FAILURE : ToolCall.Status.SUCCESS;
        return new ToolCall(result.name(), status, input, output);
    }
}
