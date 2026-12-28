package com.matthieuserra.agent.streaming;

import io.spring.streamsource.Source;
import io.spring.streamsource.flow.FlowSourceAdapter;
import org.reactivestreams.FlowAdapters;
import org.springframework.ai.streamsource.SourceAdapter;
import org.springframework.core.ReactiveAdapterRegistry;
import org.springframework.core.ReactiveTypeDescriptor;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerAdapter;
import reactor.core.publisher.Flux;

@Component
class SourceMvcAdapter {

    SourceMvcAdapter(RequestMappingHandlerAdapter mvc) {
        ReactiveAdapterRegistry registry = mvc.getReactiveAdapterRegistry();
        if (registry.getAdapter(Source.class) != null) {
            return;
        }

        registry.registerReactiveType(
                ReactiveTypeDescriptor.multiValue(Source.class, () -> SourceAdapter.toSource(Flux.empty())),
                source -> FlowAdapters.toPublisher(FlowSourceAdapter.toPublisher((Source<?>) source)),
                SourceAdapter::toSource
        );
    }
}
