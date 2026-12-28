# 02 — MCP tool calling with Spring AI

Java 25, Spring Boot 4.2.1, Angular 22 and Node.js 24.15+.

Create a PostgreSQL database named `spring_ai_agent` and set `DATABASE_PASSWORD`, `MISTRAL_API_KEY` and `LINKUP_API_KEY` before starting the application. The defaults are `DATABASE_USER=postgres` and `DATABASE_URL=jdbc:postgresql://localhost:5432/spring_ai_agent`. For a hosted database, supply a JDBC URL and credentials through those environment variables. Spring AI creates its session tables on startup, so the database user needs schema creation privileges. Tests use an isolated H2 database and local HTTP servers.

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
mvn clean package
java -jar target/spring-ai-agent-0.0.1-SNAPSHOT.jar
```

Open [the chat](http://127.0.0.1:8080/). After building the frontend, you can also run `AgentApplication` from IntelliJ.

Optionally set `MISTRAL_MODEL` to override `mistral-5-0-flash`.

## MCP tools

Spring AI discovers tools over Streamable HTTP at startup. [data.gouv.fr](https://github.com/datagouv/datagouv-mcp) provides French public data. [Linkup](https://github.com/LinkupPlatform/linkup-mcp-server) provides web search and page retrieval. Only requests to Linkup carry the `LINKUP_API_KEY` bearer token.

Try asking “Find the DVF property transactions dataset on data.gouv.fr and use Linkup to find the official explanation of its coverage.” Tool arguments go to the corresponding remote server.

## Clever Cloud

To deploy this version, use one Java Maven application at the repository root, tracking `article/02-mcp-tool-calling`. Link a PostgreSQL add-on. The `clever` profile reads its connection variables and listens on port 8080. The pre-build hook compiles Angular before Maven copies it into the JAR.

```dotenv
CC_JAVA_VERSION=25
CC_NODE_VERSION=24
CC_PRE_BUILD_HOOK=cd frontend && npx --yes npm@10.8.2 ci && npm run build
CC_JAR_PATH=target/spring-ai-agent-0.0.1-SNAPSHOT.jar
SPRING_PROFILES_ACTIVE=clever
```

Set `MISTRAL_API_KEY` and `LINKUP_API_KEY` separately in the application environment. Anyone who can reach the app can start a new chat and consume Mistral and Linkup credits.

## Sessions

The browser stores only Spring AI session IDs in local storage. On startup it sends these IDs to `POST /api/chat/summaries` to load titles and dates for available chats. Selecting a chat loads its messages from PostgreSQL with `GET /api/chat/{sessionId}`. Use **Restore chat IDs** in the sidebar to import a JSON array of session IDs.

Spring AI stores the first line of the opening message (up to 80 characters) as `title` in the session metadata. The title appears in the first stream event and the session response.

Treat the session ID as a secret. Anyone with the ID can read, continue or delete that chat. Confirming deletion sends `DELETE /api/chat/{sessionId}` to remove the session and its messages from the server. Clearing local storage only forgets IDs on this browser. Each session expires 30 days after creation. Expiry blocks access without deleting stored messages.

### Daily purge

Set `CHAT_PURGE_ENABLED=true` on the demo and restart it to permanently delete all sessions created before 02:00 Europe/Paris each day, including active sessions. PostgreSQL also deletes the related events and index entries. The job runs at 03:00 when the clocks jump forward and at the first 02:00 when they go back. It requires the application to be running at the scheduled time. The purge is disabled by default.

## Streaming

Send `POST /api/chat` with `{"message":"Hello"}`. Spring AI creates the session and generates its ID. Angular reads the SSE response directly with `fetch`.

```text
data: {"type":"session","sessionId":"abc","title":"Hello"}

data: {"type":"tool_call","name":"search_datasets","status":"SUCCESS","input":"{\"query\":\"DVF\"}","output":"[]"}

data: {"type":"text","text":"Hi"}

data: {"type":"done"}
```

Each finished tool call emits one `tool_call` event. `status` is `SUCCESS` or `FAILURE`. The `output` field holds the result or the error message. The agent can continue after a tool failure. Tool calls appear only in the live stream. Reopening a chat restores the user and assistant messages.

For the next message, send `{"message":"Continue","sessionId":"abc"}` using the ID from the first event. An unknown or expired session returns HTTP 404. A model failure can end the stream with an `error` event instead of `done`.
