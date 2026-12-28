package com.matthieuserra.agent.streaming;

import io.spring.streamsource.Source;
import io.spring.streamsource.flow.FlowSourceAdapter;
import io.spring.streamsource.task.SourceTask;
import org.springframework.core.ReactiveTypeDescriptor;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerAdapter;

import java.util.Objects;
import java.util.concurrent.Flow;

@Component
class SourceMvcAdapter {

    SourceMvcAdapter(RequestMappingHandlerAdapter mvc) {
        var registry = mvc.getReactiveAdapterRegistry();
        if (registry.getAdapter(Source.class) != null) return;

        // MVC already supports Flow.Publisher for streaming responses.
        var flow = Objects.requireNonNull(registry.getAdapter(Flow.Publisher.class));
        registry.registerReactiveType(
                ReactiveTypeDescriptor.multiValue(Source.class, () -> SourceTask.fromProducer(sink -> {}).start()),
                source -> flow.toPublisher(FlowSourceAdapter.toPublisher((Source<?>) source)),
                publisher -> FlowSourceAdapter.toSource((Flow.Publisher<?>) flow.fromPublisher(publisher))
        );
    }
}
