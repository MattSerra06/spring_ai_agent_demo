package com.matthieuserra.agent.chat;

import com.matthieuserra.agent.AgentApplication;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.ai.session.CreateSessionRequest;
import org.springframework.ai.session.Session;
import org.springframework.ai.session.SessionService;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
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
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.springframework.ai.session.SessionAttributes.PRINCIPAL_NAME;

class ChatStreamTests {

    private final CountDownLatch firstEventReceived = new CountDownLatch(1);
    private final AtomicReference<String> modelRequest = new AtomicReference<>();

    @Test
    void streamsReasoningAndResumesTheSessionAfterRestart(@TempDir Path tempDir) throws Exception {
        HttpServer mistral = mockMistral();
        mistral.start();
        String[] settings = {
                "--server.port=0",
                "--spring.datasource.url=jdbc:h2:file:" + tempDir.resolve("chat"),
                "--spring.datasource.username=sa",
                "--spring.datasource.password=",
                "--spring.ai.mistralai.api-key=test-only",
                "--spring.ai.mistralai.chat.base-url=http://127.0.0.1:" + mistral.getAddress().getPort()
        };
        try {
            String sessionId;
            String ownerCookie;
            try (ConfigurableApplicationContext application = SpringApplication.run(AgentApplication.class, settings)) {
                HttpURLConnection connection = post(chatEndpoint(application), "{\"message\":\"Hi\"}", null);
                assertThat(connection.getResponseCode()).isEqualTo(200);
                assertThat(connection.getContentType()).startsWith("text/event-stream");
                ownerCookie = readCookie(connection);
                sessionId = verifyStream(connection, application.getBean(ObjectMapper.class));
            }
            try (ConfigurableApplicationContext application = SpringApplication.run(AgentApplication.class, settings)) {
                URI chatUri = chatEndpoint(application);
                verifyOwnerCanResume(chatUri, ownerCookie, sessionId);
                verifyIsolation(application.getBean(SessionService.class), chatUri, ownerCookie, sessionId);
                verifyExpiry(application, chatUri, ownerCookie, sessionId);
            }
        } finally {
            firstEventReceived.countDown();
            mistral.stop(0);
        }
    }

    private static URI chatEndpoint(ConfigurableApplicationContext application) {
        String port = application.getEnvironment().getRequiredProperty("local.server.port");
        return URI.create("http://127.0.0.1:" + port + "/api/chat");
    }

    private static String readCookie(HttpURLConnection connection) {
        String cookieHeader = connection.getHeaderField("Set-Cookie");
        assertThat(cookieHeader).startsWith("__Host-chat=")
                .contains("HttpOnly", "Secure", "SameSite=Strict", "Max-Age=2592000");
        return cookieHeader.split(";", 2)[0];
    }

    private String verifyStream(HttpURLConnection connection, ObjectMapper mapper) throws IOException {
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
            String sessionEvent = readEvent(reader, "session");
            String sessionId = mapper.readTree(sessionEvent).get("sessionId").asString();
            assertThat(sessionId).isNotBlank();
            assertThat(readEvent(reader, "reasoning")).contains("\"text\":\"Checking\"");
            assertThat(readEvent(reader, "text")).contains("\"text\":\"Hello\"");
            firstEventReceived.countDown();
            assertThat(readEvent(reader, "text")).contains("\"text\":\" world\"");
            readEvent(reader, "done");
            assertThat(reader.readLine()).isNull();
            return sessionId;
        }
    }

    private static String readEvent(BufferedReader reader, String expectedType) throws IOException {
        String line = reader.readLine();
        assertThat(line).startsWith("data:").contains("\"type\":\"" + expectedType + "\"");
        assertThat(reader.readLine()).isEmpty();
        return line.substring("data:".length());
    }

    private HttpServer mockMistral() throws IOException {
        HttpServer mistral = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        mistral.createContext("/v1/chat/completions", exchange -> {
            try (exchange) {
                modelRequest.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                exchange.getResponseHeaders().set("Content-Type", "text/event-stream");
                exchange.sendResponseHeaders(200, 0);
                OutputStream responseBody = exchange.getResponseBody();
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
        });
        return mistral;
    }

    private void verifyOwnerCanResume(URI chatUri, String cookie, String sessionId) throws IOException {
        URI sessionsUri = chatUri.resolve("/api/sessions");
        URI sessionUri = chatUri.resolve("/api/sessions/" + sessionId);
        assertThat(get(sessionsUri, cookie)).contains(sessionId, "\"title\":\"Hi\"")
                .doesNotContain("messages", "principalName");
        assertThat(get(sessionUri, cookie)).containsSubsequence(sessionId, "user", "Hi", "assistant", "Hello world");

        HttpURLConnection followUp = resume(chatUri, cookie, sessionId);
        assertThat(followUp.getHeaderField("Set-Cookie")).isNull();
        assertThat(readBody(followUp)).contains("\"sessionId\":\"" + sessionId + "\"", "\"type\":\"done\"");
        assertThat(modelRequest.get()).contains("Hi", "Hello", "Again");
        assertThat(get(sessionUri, cookie)).containsSubsequence("Hi", "Hello world", "Again", "Hello world");
        assertThat(get(chatUri.resolve("/api/sessions?query=again"), cookie)).contains(sessionId);
        assertThat(get(chatUri.resolve("/api/sessions?query=absent"), cookie)).isEqualTo("[]");
    }

    private static void verifyIsolation(SessionService sessionService, URI chatUri, String ownerCookie,
                                        String sessionId) throws IOException {
        String otherUserCookie = "__Host-chat=" + UUID.randomUUID();
        assertThat(get(chatUri.resolve("/api/sessions"), otherUserCookie)).isEqualTo("[]");
        assertThat(get(chatUri.resolve("/api/sessions?query=again"), otherUserCookie)).isEqualTo("[]");
        assertSessionUnavailable(chatUri, otherUserCookie, sessionId);
        assertSessionUnavailable(chatUri, null, sessionId);
        assertSessionUnavailable(chatUri, ownerCookie, "unknown");

        Session unowned = sessionService.create(CreateSessionRequest.builder().build());
        assertSessionUnavailable(chatUri, ownerCookie, unowned.id());
    }

    private static void assertSessionUnavailable(URI chatUri, String cookie, String sessionId) throws IOException {
        URI sessionUri = chatUri.resolve("/api/sessions/" + sessionId);
        assertThat(open(sessionUri, cookie).getResponseCode()).isEqualTo(404);
        assertThat(resume(chatUri, cookie, sessionId).getResponseCode()).isEqualTo(404);
    }

    private static void verifyExpiry(ConfigurableApplicationContext application, URI chatUri, String cookie,
                                     String sessionId) throws IOException {
        URI sessionsUri = chatUri.resolve("/api/sessions");
        SessionService sessionService = application.getBean(SessionService.class);
        HttpURLConnection secondSessionResponse = post(chatUri, "{\"message\":\"New chat\"}", cookie);
        assertThat(secondSessionResponse.getHeaderField("Set-Cookie")).isNull();
        readBody(secondSessionResponse);
        String userId = cookie.split("=", 2)[1];
        List<Session> sessions = sessionService.findByMetadata(PRINCIPAL_NAME, userId);
        assertThat(sessions).hasSize(2);
        assertThat(sessions.getLast().expiresAt()).isCloseTo(sessions.getFirst().expiresAt(),
                within(1, ChronoUnit.SECONDS));

        application.getBean(JdbcTemplate.class)
                .update("UPDATE AI_SESSION SET expires_at = TIMESTAMP '2000-01-01 00:00:00'");
        assertThat(get(sessionsUri, cookie)).isEqualTo("[]");
        assertSessionUnavailable(chatUri, cookie, sessionId);

        HttpURLConnection newUserResponse = post(chatUri, "{\"message\":\"Fresh\"}", cookie);
        String newCookie = readCookie(newUserResponse);
        assertThat(newCookie).isNotEqualTo(cookie);
        readBody(newUserResponse);
        assertThat(get(sessionsUri, newCookie)).contains("Fresh").doesNotContain(sessionId, "Again");
    }

    private static HttpURLConnection resume(URI chatUri, String cookie, String sessionId) throws IOException {
        String request = """
                {"message":"Again","sessionId":"%s"}
                """.formatted(sessionId);
        return post(chatUri, request, cookie);
    }

    private static HttpURLConnection open(URI endpoint, String cookie) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) endpoint.toURL().openConnection();
        if (cookie != null) connection.setRequestProperty("Cookie", cookie);
        connection.setReadTimeout(10000);
        return connection;
    }

    private static String get(URI endpoint, String cookie) throws IOException {
        HttpURLConnection connection = open(endpoint, cookie);
        assertThat(connection.getHeaderField("Cache-Control")).isEqualTo("no-store");
        return readBody(connection);
    }

    private static String readBody(HttpURLConnection connection) throws IOException {
        try (InputStream body = connection.getInputStream()) {
            return new String(body.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private static HttpURLConnection post(URI endpoint, String json, String cookie) throws IOException {
        HttpURLConnection connection = open(endpoint, cookie);
        connection.setDoOutput(true);
        connection.setRequestProperty("Content-Type", "application/json");
        connection.setRequestProperty("Accept", "text/event-stream");
        try (OutputStream body = connection.getOutputStream()) {
            body.write(json.getBytes(StandardCharsets.UTF_8));
        }
        return connection;
    }
}
