package com.matthieuserra.agent;

import org.springframework.ai.agent.Agent;
import org.springframework.ai.agent.AgentRun;
import org.springframework.ai.agent.RunIdentification;
import org.springframework.stereotype.Service;

@Service
public class AgentServiceImpl implements AgentService {

    private final Agent<String, String> agent;

    public AgentServiceImpl(Agent<String, String> agent) {
        this.agent = agent;
    }

    @Override
    public AgentRun<String> stream(String sessionId, String message) {
        return agent.run(message, RunIdentification.forSession(sessionId));
    }
}
