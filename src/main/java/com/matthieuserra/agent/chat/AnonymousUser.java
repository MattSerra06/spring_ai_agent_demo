package com.matthieuserra.agent.chat;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.web.context.annotation.RequestScope;
import org.springframework.web.util.WebUtils;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

@Component
@RequestScope
class AnonymousUser {

    private static final String COOKIE_NAME = "__Host-chat";

    private final HttpServletResponse response;
    private final String userId;

    AnonymousUser(HttpServletRequest request, HttpServletResponse response) {
        this.response = response;
        Cookie cookie = WebUtils.getCookie(request, COOKIE_NAME);
        this.userId = cookie == null ? null : cookie.getValue();
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    String id() {
        return userId;
    }

    String issueCookie(Duration lifetime) {
        String newUserId = UUID.randomUUID().toString();
        ResponseCookie cookie = ResponseCookie.from(COOKIE_NAME, newUserId)
                .path("/")
                .secure(true)
                .httpOnly(true)
                .sameSite("Strict")
                .maxAge(lifetime)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
        return newUserId;
    }

    void reportExpiry(Instant expiresAt) {
        response.setHeader("X-Chat-Expires-At", Long.toString(expiresAt.toEpochMilli()));
    }
}
