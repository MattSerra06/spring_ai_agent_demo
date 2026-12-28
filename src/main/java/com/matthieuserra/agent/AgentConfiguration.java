package com.matthieuserra.agent;

import org.springframework.ai.agent.Agent;
import org.springframework.ai.agent.RunIdentification;
import org.springframework.ai.agent.chatclient.ChatClientAgent;
import org.springframework.ai.agent.session.SessionFeature;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.session.SessionService;
import org.springframework.ai.session.compaction.ChatModelSummarizer;
import org.springframework.ai.session.compaction.TokenCountTrigger;
import org.springframework.ai.session.compaction.WindowCompactionStrategy;
import org.springframework.ai.tokenizer.JTokkitTokenCountEstimator;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class AgentConfiguration {

    @Bean
    public ChatClient chatClient(ChatModel chatModel) {
        return ChatClient.builder(chatModel).build();
    }

    @Bean
    public Agent<String, String> agent(ChatClient chatClient, SessionService sessionService, ChatModel chatModel,
            @Value("${chat.compaction.token-threshold}") int tokenThreshold) {
        TokenCountTrigger compactionTrigger = TokenCountTrigger.builder()
                .tokenCountEstimator(new JTokkitTokenCountEstimator())
                .threshold(tokenThreshold)
                .build();
        WindowCompactionStrategy compactionStrategy = WindowCompactionStrategy.builder()
                .lastTurns(3)
                .summarizer(ChatModelSummarizer.builder(chatModel).build())
                .build();

        return ChatClientAgent.builder(chatClient)
                .name("assistant")
                .enable(new SessionFeature(sessionService, compactionTrigger, compactionStrategy))
                .build();
    }

    @Bean
    public AgentService agentService(Agent<String, String> agent) {
        return (sessionId, message) -> agent.run(message, RunIdentification.forSession(sessionId));
    }
}
