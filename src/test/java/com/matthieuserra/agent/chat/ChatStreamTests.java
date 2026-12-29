package com.matthieuserra.agent.chat;

import com.matthieuserra.agent.AgentApplication;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.session.CreateSessionRequest;
import org.springframework.ai.session.Session;
import org.springframework.ai.session.SessionService;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.temporal.ChronoUnit;
import java.util.Objects;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

class ChatStreamTests {

    private final CountDownLatch firstEventReceived = new CountDownLatch(1);
    private final ObjectMapper json = new ObjectMapper();
    private final AtomicReference<String> modelRequest = new AtomicReference<>();

    @Test
    void callsBothMcpServersAndResumesTheSessionAfterRestart(@TempDir Path tempDir) throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/mcp", mockMcp("search_datasets", null));
        server.createContext("/linkup", mockMcp("linkup_search", "Bearer test-linkup"));
        server.createContext("/v1/chat/completions", mockMistral());
        server.start();
        String baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
        String[] settings = {
                "--server.port=0",
                "--LINKUP_API_KEY=test-linkup",
                "--spring.ai.mcp.client.streamable-http.connections.datagouv.url=" + baseUrl,
                "--spring.ai.mcp.client.streamable-http.connections.linkup.url=" + baseUrl,
                "--spring.ai.mcp.client.streamable-http.connections.linkup.endpoint=/linkup",
                "--spring.datasource.url=jdbc:h2:file:" + tempDir.resolve("chat"),
                "--spring.datasource.username=sa",
                "--spring.datasource.password=",
                "--spring.ai.mistralai.api-key=test-only",
                "--spring.ai.mistralai.chat.base-url=" + baseUrl
        };
        try {
            String sessionId;
            try (ConfigurableApplicationContext application = SpringApplication.run(AgentApplication.class, settings)) {
                HttpURLConnection connection = post(chatEndpoint(application), "{\"message\":\"Hi\"}");
                assertThat(connection.getResponseCode()).isEqualTo(200);
                assertThat(connection.getContentType()).startsWith("text/event-stream");
                assertThat(connection.getHeaderField("Set-Cookie")).isNull();
                sessionId = verifyStream(connection);
                assertThat(modelRequest.get()).contains("Result from search_datasets", "Search quota exceeded")
                        .doesNotContain("test-linkup");
            }
            try (ConfigurableApplicationContext application = SpringApplication.run(AgentApplication.class, settings)) {
                URI chatUri = chatEndpoint(application);
                verifySessionRestored(chatUri, sessionId);
                assertSessionUnavailable(chatUri, "unknown");

                SessionService sessions = application.getBean(SessionService.class);
                verifyHistory(chatUri, sessions, sessionId);
                Session session = sessions.findById(sessionId);
                assertThat(session.metadata()).containsEntry("title", "Hi");
                assertThat(session.expiresAt()).isCloseTo(session.createdAt().plus(30, ChronoUnit.DAYS),
                        within(1, ChronoUnit.SECONDS));
                application.getBean(JdbcTemplate.class)
                        .update("UPDATE AI_SESSION SET expires_at = TIMESTAMP '2000-01-01 00:00:00'");
                assertSessionUnavailable(chatUri, sessionId);
                assertThat(summaries(chatUri, sessionId)).isEqualTo("[]");
            }
        } finally {
            firstEventReceived.countDown();
            server.stop(0);
        }
    }

    private static URI chatEndpoint(ConfigurableApplicationContext application) {
        String port = application.getEnvironment().getRequiredProperty("local.server.port");
        return URI.create("http://127.0.0.1:" + port + "/api/chat");
    }

    private String verifyStream(HttpURLConnection connection) throws IOException {
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
            String sessionEvent = readEvent(reader, "session");
            assertThat(sessionEvent).contains("\"title\":\"Hi\"");
            String sessionId = json.readTree(sessionEvent).get("sessionId").asString();
            assertThat(sessionId).isNotBlank();
            String firstTool = verifyToolCall(json.readTree(readEvent(reader, "tool_call")));
            String secondTool = verifyToolCall(json.readTree(readEvent(reader, "tool_call")));
            assertThat(firstTool).isNotEqualTo(secondTool);
            assertThat(readEvent(reader, "reasoning")).contains("\"text\":\"Checking\"");
            assertThat(readEvent(reader, "text")).contains("\"text\":\"Hello\"");
            firstEventReceived.countDown();
            assertThat(readEvent(reader, "text")).contains("\"text\":\" world\"");
            readEvent(reader, "done");
            assertThat(reader.readLine()).isNull();
            return sessionId;
        }
    }

    private static String verifyToolCall(JsonNode call) {
        String name = call.get("name").asString();
        assertThat(name).isIn("search_datasets", "linkup_search");
        assertThat(call.get("input").asString()).isEqualTo("{}");
        assertThat(call.get("type").asString()).isEqualTo("tool_call");
        if (name.equals("linkup_search")) {
            assertThat(call.get("status").asString()).isEqualTo("FAILURE");
            assertThat(call.get("output").asString()).contains("Search quota exceeded");
        } else {
            assertThat(call.get("status").asString()).isEqualTo("SUCCESS");
            assertThat(call.get("output").asString()).contains("Result from " + name);
        }
        return name;
    }

    private static String readEvent(BufferedReader reader, String expectedType) throws IOException {
        String line = reader.readLine();
        assertThat(line).startsWith("data:").contains("\"type\":\"" + expectedType + "\"");
        assertThat(reader.readLine()).isEmpty();
        return line.substring("data:".length());
    }

    private HttpHandler mockMcp(String toolName, String expectedAuthorization) {
        return exchange -> {
            try (exchange) {
                if (!Objects.equals(exchange.getRequestHeaders().getFirst("Authorization"), expectedAuthorization)) {
                    exchange.sendResponseHeaders(401, -1);
                    return;
                }
                if (!exchange.getRequestMethod().equals("POST")) {
                    exchange.sendResponseHeaders(405, -1);
                    return;
                }
                JsonNode request = json.readTree(exchange.getRequestBody());
                if (!request.has("id")) {
                    exchange.sendResponseHeaders(202, -1);
                    return;
                }
                String result = switch (request.get("method").asString()) {
                    case "initialize" -> """
                            {"protocolVersion":"2025-06-18","capabilities":{"tools":{}},"serverInfo":{"name":"%s","version":"1"}}
                            """.formatted(toolName);
                    case "tools/list" -> """
                            {"tools":[{"name":"%s","description":"Search","inputSchema":{"type":"object","properties":{}}}]}
                            """.formatted(toolName);
                    case "tools/call" -> toolName.equals("linkup_search") ? """
                            {"isError":true,"content":[{"type":"text","text":"Search quota exceeded"}]}
                            """ : """
                            {"content":[{"type":"text","text":"Result from %s"}]}
                            """.formatted(toolName);
                    default -> "{}";
                };
                byte[] response = """
                        {"jsonrpc":"2.0","id":%s,"result":%s}
                        """.formatted(request.get("id"), result).getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, response.length);
                exchange.getResponseBody().write(response);
            }
        };
    }

    private HttpHandler mockMistral() {
        return exchange -> {
            try (exchange) {
                modelRequest.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                exchange.getResponseHeaders().set("Content-Type", "text/event-stream");
                exchange.sendResponseHeaders(200, 0);
                OutputStream responseBody = exchange.getResponseBody();
                if (!modelRequest.get().contains("Result from")) {
                    responseBody.write("""
                            data: {"id":"a","created":1,"model":"test","choices":[{"index":0,"delta":{"role":"assistant","tool_calls":[{"index":0,"id":"abc123xyz","type":"function","function":{"name":"search_datasets","arguments":"{}"}}]}}]}

                            data: {"id":"a","created":1,"model":"test","choices":[{"index":0,"delta":{"tool_calls":[{"index":1,"id":"def456xyz","type":"function","function":{"name":"linkup_search","arguments":"{}"}}]},"finish_reason":"tool_calls"}]}

                            data: [DONE]

                            """.getBytes(StandardCharsets.UTF_8));
                    return;
                }
                responseBody.write("""
                        data: {"id":"a","created":1,"model":"test","choices":[{"index":0,"delta":{"role":"assistant","content":[{"type":"thinking","thinking":[{"type":"text","text":"Checking"}]}]}}]}

                        data: {"id":"a","created":1,"model":"test","choices":[{"index":0,"delta":{"content":"Hello"}}]}

                        """.getBytes(StandardCharsets.UTF_8));
                responseBody.flush();
                // Do not finish the model response until the HTTP client sees the first event.
                if (!firstEventReceived.await(15, TimeUnit.SECONDS)) return;
                responseBody.write("""
                        data: {"id":"a","created":1,"model":"test","choices":[{"index":0,"delta":{"content":" world"},"finish_reason":"stop"}]}

                        data: [DONE]

                        """.getBytes(StandardCharsets.UTF_8));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        };
    }

    private void verifySessionRestored(URI chatUri, String sessionId) throws IOException {
        URI sessionUri = URI.create(chatUri + "/" + sessionId);
        HttpURLConnection session = open(sessionUri);
        assertThat(session.getHeaderField("Cache-Control")).isEqualTo("no-store");
        String history = readBody(session);
        assertThat(history).contains("\"title\":\"Hi\"");
        assertThat(history).containsSubsequence(sessionId, "user", "Hi", "assistant", "Hello world");
        assertThat(history).doesNotContain("\"tool\"", "toolCall", "search_datasets", "linkup_search", "Search quota exceeded");

        HttpURLConnection followUp = resume(chatUri, sessionId);
        assertThat(readBody(followUp)).contains("\"sessionId\":\"" + sessionId + "\"", "\"type\":\"done\"");
        assertThat(modelRequest.get()).contains("You are Pistou", "Hi", "Hello", "Again");
        assertThat(readBody(open(sessionUri))).containsSubsequence("Hi", "Hello world", "Again", "Hello world");
    }

    private static void verifyHistory(URI chatUri, SessionService sessions, String sessionId) throws IOException {
        String oldId = sessions.create(CreateSessionRequest.builder().build()).id();
        sessions.appendMessage(oldId, new UserMessage("Older chat\nSecond line"));
        assertThat(summaries(chatUri, sessionId)).contains(sessionId, "\"title\":\"Hi\"")
                .doesNotContain(oldId, "messages", "Hello world");
        assertThat(summaries(chatUri, oldId, "unknown", sessionId))
                .containsSubsequence(oldId, "Older chat", sessionId).doesNotContain("unknown", "Second line");

        HttpURLConnection delete = open(URI.create(chatUri + "/" + oldId));
        delete.setRequestMethod("DELETE");
        assertThat(delete.getResponseCode()).isEqualTo(204);
        assertSessionUnavailable(chatUri, oldId);
        assertThat(summaries(chatUri, oldId, sessionId)).contains(sessionId).doesNotContain(oldId);
    }

    private static String summaries(URI chatUri, String... ids) throws IOException {
        String body = new ObjectMapper().writeValueAsString(ids);
        return readBody(post(URI.create(chatUri + "/summaries"), body));
    }

    private static void assertSessionUnavailable(URI chatUri, String sessionId) throws IOException {
        URI sessionUri = URI.create(chatUri + "/" + sessionId);
        assertThat(open(sessionUri).getResponseCode()).isEqualTo(404);
        assertThat(resume(chatUri, sessionId).getResponseCode()).isEqualTo(404);
    }

    private static HttpURLConnection resume(URI chatUri, String sessionId) throws IOException {
        return post(chatUri, """
                {"message":"Again","sessionId":"%s"}
                """.formatted(sessionId));
    }

    private static HttpURLConnection open(URI endpoint) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) endpoint.toURL().openConnection();
        connection.setReadTimeout(10000);
        return connection;
    }

    private static String readBody(HttpURLConnection connection) throws IOException {
        try (InputStream body = connection.getInputStream()) {
            return new String(body.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private static HttpURLConnection post(URI endpoint, String json) throws IOException {
        HttpURLConnection connection = open(endpoint);
        connection.setDoOutput(true);
        connection.setRequestProperty("Content-Type", "application/json");
        connection.setRequestProperty("Accept", "text/event-stream, application/json");
        try (OutputStream body = connection.getOutputStream()) {
            body.write(json.getBytes(StandardCharsets.UTF_8));
        }
        return connection;
    }
}
