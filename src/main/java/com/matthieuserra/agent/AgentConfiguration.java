package com.matthieuserra.agent;

import org.springframework.ai.agent.Agent;
import org.springframework.ai.agent.chatclient.ChatClientAgent;
import org.springframework.ai.agent.checkpoint.CheckpointFeature;
import org.springframework.ai.agent.session.SessionFeature;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.mcp.ToolContextToMcpMetaConverter;
import org.springframework.ai.session.SessionService;
import org.springframework.ai.session.compaction.ChatModelSummarizer;
import org.springframework.ai.session.compaction.TokenCountTrigger;
import org.springframework.ai.session.compaction.WindowCompactionStrategy;
import org.springframework.ai.tokenizer.JTokkitTokenCountEstimator;
import org.springframework.ai.tool.ToolCallbackProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.Optional;

@Configuration
public class AgentConfiguration {

    @Bean
    public ToolContextToMcpMetaConverter mcpMetadata() {
        // Keep the agent's execution context out of remote MCP requests.
        return ToolContextToMcpMetaConverter.noOp();
    }

    @Bean
    public ChatClient chatClient(ChatModel chatModel, Optional<ToolCallbackProvider> mcpTools) {
        var builder = ChatClient.builder(chatModel);
        mcpTools.ifPresent(builder::defaultTools);
        return builder.build();
    }

    @Bean
    public Agent<String, String> agent(ChatClient chatClient, SessionService sessionService, ChatModel chatModel,
            @Value("${chat.compaction.token-threshold}") int tokenThreshold) {
        return ChatClientAgent.builder(chatClient)
                .name("assistant")
                .enable(new CheckpointFeature())
                .enable(new SessionFeature(sessionService,
                        TokenCountTrigger.builder()
                                .tokenCountEstimator(new JTokkitTokenCountEstimator())
                                .threshold(tokenThreshold)
                                .build(),
                        WindowCompactionStrategy.builder()
                                .lastTurns(3)
                                .summarizer(ChatModelSummarizer.builder(chatModel).build())
                                .build()))
                .build();
    }
}
