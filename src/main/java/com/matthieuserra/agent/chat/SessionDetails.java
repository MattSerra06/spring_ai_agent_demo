package com.matthieuserra.agent.chat;

import java.util.List;

public record SessionDetails(String id, long createdAt, List<SessionMessage> messages) {

    public record SessionMessage(String role, String text) {}
}
