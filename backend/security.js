// Security headers, request checks, rate limiting and error pages
const path = require("path");

const isProduction = process.env.NODE_ENV === "production";

// A simple limiter that remembers counts in memory per visitor (IP address).
// Counts start again from zero when the server restarts.
function createLimiter({ windowMs, max, message }) {
    const hits = new Map();

    setInterval(() => {
        const now = Date.now();

        for (const [key, entry] of hits) {
            if (now - entry.start > windowMs) hits.delete(key);
        }
    }, windowMs).unref();

    function entryFor(req) {
        const now = Date.now();
        let entry = hits.get(req.ip);

        if (!entry || now - entry.start > windowMs) {
            entry = { count: 0, start: now };
            hits.set(req.ip, entry);
        }

        return entry;
    }

    return {
        // Stops the request if the limit is already used up
        check(req, res, next) {
            if (entryFor(req).count >= max) {
                return res.status(429).json({ success: false, message });
            }
            next();
        },

        // Counts one use
        hit(req) {
            entryFor(req).count++;
        },

        // Forgets the visitor (for example after a successful login)
        reset(req) {
            hits.delete(req.ip);
        }
    };
}

// What the browser is allowed to load. Everything must come from our own
// site, except Google Fonts.
const CONTENT_SECURITY_POLICY = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
].join("; ");

// Call this right after creating the Express app
function setup(app) {
    app.disable("x-powered-by");

    // Behind a proxy such as Nginx, set TRUST_PROXY=1 so visitors' real
    // addresses are used and secure cookies work
    const proxyHops = Number(process.env.TRUST_PROXY);
    if (proxyHops > 0) app.set("trust proxy", proxyHops);

    // Security headers on every response
    app.use((req, res, next) => {
        res.setHeader("Content-Security-Policy", CONTENT_SECURITY_POLICY);
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("X-Frame-Options", "DENY");
        res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
        res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        res.setHeader("Cross-Origin-Opener-Policy", "same-origin");

        if (isProduction) {
            res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
        }

        next();
    });

    // API answers belong to one person, so browsers must not keep copies
    app.use("/api", (req, res, next) => {
        res.setHeader("Cache-Control", "no-store");
        next();
    });

    // CSRF protection: a request that changes data must come from our own site
    app.use("/api", (req, res, next) => {
        if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();

        const origin = req.get("origin");

        if (origin) {
            let originHost = "";

            try {
                originHost = new URL(origin).host;
            } catch (error) {
                originHost = "";
            }

            if (originHost !== req.get("host")) {
                return res.status(403).json({
                    success: false,
                    message: "Request blocked."
                });
            }
        } else if (req.get("sec-fetch-site") === "cross-site") {
            return res.status(403).json({
                success: false,
                message: "Request blocked."
            });
        }

        next();
    });

    // General limit: 600 API requests per minute per visitor
    const apiLimiter = createLimiter({
        windowMs: 60 * 1000,
        max: 600,
        message: "Too many requests. Please slow down."
    });

    app.use("/api", (req, res, next) => {
        apiLimiter.hit(req);
        apiLimiter.check(req, res, next);
    });
}

function errorHandler(error, req, res, next) {
    if (res.headersSent) return next(error);

    if (error && error.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Invalid request data."
        });
    }

    if (error && error.type === "entity.too.large") {
        return res.status(413).json({
            success: false,
            message: "The request is too large."
        });
    }

    console.error(error);

    if (req.path.startsWith("/api/")) {
        return res.status(500).json({
            success: false,
            message: "Something went wrong on our side. Please try again."
        });
    }

    res.status(500).send("Something went wrong. Please try again.");
}

// Call this after all routes: "not found" answers and the error handler
function finish(app, frontendDir) {
    app.use("/api", (req, res) => {
        res.status(404).json({ success: false, message: "Not found." });
    });

    app.use((req, res) => {
        res.status(404).sendFile(path.join(frontendDir, "404.html"));
    });

    app.use(errorHandler);
}

module.exports = { createLimiter, setup, finish };