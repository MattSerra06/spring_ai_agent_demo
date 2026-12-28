package com.matthieuserra.agent.chat;

import com.fasterxml.jackson.annotation.JsonTypeInfo;
import com.fasterxml.jackson.annotation.JsonTypeName;

@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, property = "type")
public sealed interface ChatEvent {

    @JsonTypeName("session")
    record Session(String sessionId, String title) implements ChatEvent {}

    @JsonTypeName("text")
    record Token(String text) implements ChatEvent {}

    @JsonTypeName("reasoning")
    record Reasoning(String text, String summary) implements ChatEvent {}

    @JsonTypeName("error")
    record Error(int code, String text) implements ChatEvent {}

    @JsonTypeName("done")
    record Done() implements ChatEvent {}
}
