# 01 — A conversational agent with Spring AI

Java 25, Spring Boot 4.2.1, Angular 22 and Node.js 24.15+.

Create a PostgreSQL database named `spring_ai_agent` and set `DATABASE_PASSWORD` and `MISTRAL_API_KEY` before starting the application. The defaults are `DATABASE_USER=postgres` and `DATABASE_URL=jdbc:postgresql://localhost:5432/spring_ai_agent`. For a hosted database, supply a JDBC URL and credentials through those environment variables. Spring AI creates its session tables on startup, so the database user needs schema creation privileges. Tests use an isolated H2 database.

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
mvn clean package
java -jar target/spring-ai-agent-0.0.1-SNAPSHOT.jar
```

Open [the chat](http://127.0.0.1:8080/). After building the frontend, you can also run `AgentApplication` from IntelliJ.

Set `MISTRAL_API_KEY` in the environment used to launch Spring Boot. Optionally set `MISTRAL_MODEL` to override `mistral-5-0-flash`.

## Clever Cloud

Use one Java Maven application at the repository root, tracking `article/01-conversational-agent`. Link a PostgreSQL add-on. The `clever` profile reads its connection variables and listens on port 8080. The pre-build hook compiles Angular before Maven copies it into the JAR.

```dotenv
CC_JAVA_VERSION=25
CC_NODE_VERSION=24
CC_PRE_BUILD_HOOK=cd frontend && npx --yes npm@10.8.2 ci && npm run build
CC_JAR_PATH=target/spring-ai-agent-0.0.1-SNAPSHOT.jar
SPRING_PROFILES_ACTIVE=clever
```

Set `MISTRAL_API_KEY` separately in the application environment. Restrict access to the demo to control model costs. Anyone who can reach the app can start a new chat.

## Anonymous sessions

The first message sets a secure, HTTP-only cookie for 30 days. Spring AI indexes the anonymous user ID under `SessionAttributes.PRINCIPAL_NAME`. All sessions for that browser share the original expiry. Opening another chat does not extend it.

- `GET /api/sessions` lists the current user's sessions, newest first. Add `?query=hello` to search previous questions.
- `GET /api/sessions/{sessionId}` loads the selected session's user and assistant messages.
- `POST /api/chat` starts or resumes a session and streams the reply.

The browser sends the cookie automatically. API clients must keep it between requests. Clearing it or reaching expiry starts a fresh history on the next message. Expired sessions are hidden and are not deleted by the application.

## Streaming

Send `POST /api/chat` with `{"message":"Hello"}`. Spring AI generates the session ID. Angular reads the SSE response directly with `fetch`.

```text
data: {"type":"session","sessionId":"abc"}

data: {"type":"text","text":"Hi"}

data: {"type":"done"}
```

For the next message, send `{"message":"Continue","sessionId":"abc"}` with the same cookie. An unknown, expired or unowned session returns HTTP 404. A model failure can end the stream with an `error` event instead of `done`.
