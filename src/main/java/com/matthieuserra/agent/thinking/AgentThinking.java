package com.matthieuserra.agent.thinking;

import org.springframework.ai.tool.annotation.ToolParam;

public record AgentThinking(
        @ToolParam(description = "Your reasoning for calling this tool", required = true)
        String innerThought
) {
}
