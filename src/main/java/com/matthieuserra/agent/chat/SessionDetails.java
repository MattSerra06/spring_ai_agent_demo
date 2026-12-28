package com.matthieuserra.agent.chat;

import java.util.List;

public record SessionDetails(String id, String title, long createdAt, List<SessionMessage> messages) {

    public record SessionMessage(String role, String text) {}
}
