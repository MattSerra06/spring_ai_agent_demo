package com.matthieuserra.agent;

import io.modelcontextprotocol.client.transport.HttpClientStreamableHttpTransport;
import org.springframework.ai.mcp.ToolContextToMcpMetaConverter;
import org.springframework.ai.mcp.customizer.McpClientCustomizer;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;

import java.net.http.HttpRequest;

@Configuration
class McpConfiguration {

    @Bean
    McpClientCustomizer<HttpClientStreamableHttpTransport.Builder> linkupAuthorization(
            @Value("${LINKUP_API_KEY}") String apiKey) {
        return (name, transport) -> {
            if ("linkup".equals(name)) {
                transport.requestBuilder(HttpRequest.newBuilder().header(HttpHeaders.AUTHORIZATION, "Bearer " + apiKey));
            }
        };
    }

    @Bean
    ToolContextToMcpMetaConverter mcpMetadata() {
        // Keep the agent's execution context out of remote tool requests.
        return ToolContextToMcpMetaConverter.noOp();
    }
}
