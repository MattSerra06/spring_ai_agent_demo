package com.matthieuserra.agent;

import org.springframework.ai.agent.AgentRun;

public interface AgentService {

    /** The caller must consume and close the run with try-with-resources. */
    AgentRun<String> stream(String sessionId, String message);
}
