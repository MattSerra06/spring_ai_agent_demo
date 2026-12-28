package com.matthieuserra.agent.chat;

import com.matthieuserra.agent.AgentApplication;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.SpringApplication;
import tools.jackson.databind.ObjectMapper;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

class ChatStreamTests {

    @Test
    void streamsToolResultsAndResumesTheSessionAfterRestart(@TempDir Path tempDir) throws Exception {
        var firstReceived = new CountDownLatch(1);
        var json = new ObjectMapper();
        var modelRequest = new AtomicReference<String>();
        var mistral = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        mistral.createContext("/mcp", exchange -> {
            try (exchange) {
                if (!exchange.getRequestMethod().equals("POST")) {
                    exchange.sendResponseHeaders(405, -1);
                    return;
                }
                var request = json.readTree(exchange.getRequestBody());
                if (!request.has("id")) {
                    exchange.sendResponseHeaders(202, -1);
                    return;
                }
                var result = switch (request.get("method").asString()) {
                    case "initialize" -> """
                            {"protocolVersion":"2025-06-18","capabilities":{"tools":{}},"serverInfo":{"name":"datagouv","version":"1"}}
                            """;
                    case "tools/list" -> """
                            {"tools":[{"name":"search_datasets","description":"Search datasets","inputSchema":{"type":"object","properties":{}}}]}
                            """;
                    case "tools/call" -> """
                            {"content":[{"type":"text","text":"Local dataset"}]}
                            """;
                    default -> "{}";
                };
                var response = """
                        {"jsonrpc":"2.0","id":%s,"result":%s}
                        """.formatted(request.get("id"), result).getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, response.length);
                exchange.getResponseBody().write(response);
            }
        });
        mistral.createContext("/v1/chat/completions", exchange -> {
            try (exchange) {
                var request = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "text/event-stream");
                exchange.sendResponseHeaders(200, 0);
                var out = exchange.getResponseBody();
                if (modelRequest.getAndSet(request) == null) {
                    var tool = json.readTree(request).at("/tools/0/function/name").asString();
                    out.write("""
                            data: {"id":"a","created":1,"model":"test","choices":[{"index":0,"delta":{"role":"assistant","tool_calls":[{"index":0,"id":"abc123xyz","type":"function","function":{"name":"%s","arguments":"{}"}}]},"finish_reason":"tool_calls"}]}

                            data: [DONE]

                            """.formatted(tool).getBytes(StandardCharsets.UTF_8));
                    return;
                }
                out.write("""
                        data: {"id":"a","created":1,"model":"test","choices":[{"index":0,"delta":{"role":"assistant","content":[{"type":"thinking","thinking":[{"type":"text","text":"Checking"}]}]}}]}

                        data: {"id":"a","created":1,"model":"test","choices":[{"index":0,"delta":{"content":"Hello"}}]}

                        """.getBytes(StandardCharsets.UTF_8));
                out.flush();
                // Do not finish the model response until the HTTP client sees the first event.
                if (!firstReceived.await(15, TimeUnit.SECONDS)) return;
                out.write("""
                        data: {"id":"a","created":1,"model":"test","choices":[{"index":0,"delta":{"content":" world"},"finish_reason":"stop"}]}

                        data: [DONE]

                        """.getBytes(StandardCharsets.UTF_8));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        });
        mistral.start();
        String[] settings = {
                "--server.port=0",
                "--spring.datasource.url=jdbc:h2:file:" + tempDir.resolve("chat"),
                "--spring.datasource.username=sa",
                "--spring.datasource.password=",
                "--spring.ai.mistralai.api-key=test-only",
                "--spring.ai.mcp.client.streamable-http.connections.datagouv.url=http://127.0.0.1:" + mistral.getAddress().getPort(),
                "--spring.ai.mistralai.chat.base-url=http://127.0.0.1:" + mistral.getAddress().getPort()
        };
        try {
            String id;
            try (var app = SpringApplication.run(AgentApplication.class, settings)) {
                var port = app.getEnvironment().getRequiredProperty("local.server.port");

                var uri = URI.create("http://127.0.0.1:" + port + "/api/chat");
                var http = post(uri, "{\"message\":\"Hi\"}");
                assertThat(http.getResponseCode()).isEqualTo(200);
                assertThat(http.getContentType()).startsWith("text/event-stream");
                try (var reader = new BufferedReader(new InputStreamReader(http.getInputStream(), StandardCharsets.UTF_8))) {
                    var first = reader.readLine();
                    assertThat(first).startsWith("data:").contains("\"type\":\"session\"");
                    id = app.getBean(ObjectMapper.class).readTree(first.substring(5)).get("sessionId").asString();
                    assertThat(id).isNotBlank();
                    assertThat(reader.readLine()).isEmpty();
                    assertThat(reader.readLine()).startsWith("data:").contains("\"type\":\"reasoning\"", "\"text\":\"Checking\"");
                    assertThat(reader.readLine()).isEmpty();
                    assertThat(reader.readLine()).startsWith("data:").contains("\"type\":\"text\"", "\"text\":\"Hello\"");
                    assertThat(reader.readLine()).isEmpty();
                    firstReceived.countDown();
                    assertThat(reader.readLine()).contains("\"text\":\" world\"");
                    assertThat(reader.readLine()).isEmpty();
                    assertThat(reader.readLine()).contains("\"type\":\"done\"");
                    assertThat(reader.readLine()).isEmpty();
                    assertThat(reader.readLine()).isNull();
                }
                assertThat(modelRequest.get()).contains("search_datasets", "Local dataset");
            }
            try (var app = SpringApplication.run(AgentApplication.class, settings)) {
                var port = app.getEnvironment().getRequiredProperty("local.server.port");
                var uri = URI.create("http://127.0.0.1:" + port + "/api/chat");
                var followUp = post(uri, """
                        {"message":"Again","sessionId":"%s"}
                        """.formatted(id));
                try (var body = followUp.getInputStream()) {
                    assertThat(new String(body.readAllBytes(), StandardCharsets.UTF_8))
                            .contains("\"sessionId\":\"" + id + "\"", "\"type\":\"done\"");
                }
                assertThat(modelRequest.get()).contains("Hi", "Hello", "Again");
                var unknown = post(uri, """
                        {"message":"Hi","sessionId":"unknown"}
                        """);
                assertThat(unknown.getResponseCode()).isEqualTo(404);
            }
        } finally {
            firstReceived.countDown();
            mistral.stop(0);
        }
    }

    private static HttpURLConnection post(URI uri, String json) throws Exception {
        var http = (HttpURLConnection) uri.toURL().openConnection();
        http.setReadTimeout(10000);
        http.setDoOutput(true);
        http.setRequestProperty("Content-Type", "application/json");
        http.setRequestProperty("Accept", "text/event-stream");
        try (var body = http.getOutputStream()) {
            body.write(json.getBytes(StandardCharsets.UTF_8));
        }
        return http;
    }
}
