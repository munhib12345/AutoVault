const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const db = require("../backend/database");

const BASE = process.env.TEST_URL || "http://localhost:3000";
const RUN = Date.now().toString(36);
const PASSWORD = "TestPass123!";

// A tiny valid 1x1 PNG picture
const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64"
);

// A tiny "browser" that remembers cookies between requests
function createClient() {
    const cookies = new Map();

    async function request(method, url, body) {
        const headers = { Origin: BASE };
        let payload;

        if (body instanceof FormData) {
            payload = body;
        } else if (body !== undefined) {
            headers["Content-Type"] = "application/json";
            payload = JSON.stringify(body);
        }

        if (cookies.size > 0) {
            headers.Cookie = Array.from(cookies, ([name, value]) => `${name}=${value}`).join("; ");
        }

        const response = await fetch(BASE + url, {
            method,
            headers,
            body: payload,
            redirect: "manual"
        });

        for (const line of response.headers.getSetCookie()) {
            const [pair, ...attributes] = line.split(";");
            const index = pair.indexOf("=");
            const name = pair.slice(0, index).trim();
            const value = pair.slice(index + 1).trim();

            const expired = attributes.some(attribute =>
                /^\s*expires=/i.test(attribute) &&
                new Date(attribute.split("=")[1]).getTime() < Date.now()
            );

            if (!value || expired) {
                cookies.delete(name);
            } else {
                cookies.set(name, value);
            }
        }

        const text = await response.text();
        let data = null;

        try {
            data = JSON.parse(text);
        } catch (error) {
            // Not JSON (for example the 404 page)
        }

        return { status: response.status, data, text, headers: response.headers };
    }

    return {
        get: url => request("GET", url),
        post: (url, body) => request("POST", url, body),
        put: (url, body) => request("PUT", url, body),
        patch: (url, body) => request("PATCH", url, body),
        delete: url => request("DELETE", url)
    };
}

// Sends a POST with exactly the headers we choose. Returns the status code.
function rawPost(urlPath, headers) {
    return new Promise((resolve, reject) => {
        const target = new URL(BASE);

        const request = http.request({
            hostname: target.hostname,
            port: target.port,
            path: urlPath,
            method: "POST",
            headers: { "Content-Type": "application/json", ...headers }
        }, response => {
            response.resume();
            response.on("end", () => resolve(response.statusCode));
        });

        request.on("error", reject);
        request.end(JSON.stringify({ email: "nobody@example.com", password: "whatever123" }));
    });
}

// Builds the form used to add or edit a listing
function listingForm(overrides = {}, image = "png") {
    const fields = {
        title: `Autotest Corolla ${RUN}`,
        brand: "Toyota",
        model: "Corolla",
        year: "2022",
        price: "6500000",
        mileage: "25000",
        condition: "Used",
        transmission: "Automatic",
        fuel: "Petrol",
        location: "Karachi",
        description: "Automated test listing.",
        ...overrides
    };

    const form = new FormData();

    for (const [key, value] of Object.entries(fields)) {
        form.append(key, value);
    }

    if (image === "png") {
        form.append("image", new Blob([PNG], { type: "image/png" }), "test.png");
    } else if (image === "fake") {
        form.append("image", new Blob(["this is not a picture"], { type: "image/jpeg" }), "fake.jpg");
    }

    return form;
}

async function registerUser(client, label) {
    const email = `autotest-${RUN}-${label}@example.com`;

    const response = await client.post("/api/auth/register", {
        name: `Autotest ${label}`,
        email,
        phone: "03001234567",
        password: PASSWORD
    });

    assert.equal(response.status, 201, response.data && response.data.message);
    return email;
}

const visitor = createClient();
const sellerClient = createClient();
const adminClient = createClient();

const sellerEmail = `autotest-${RUN}-seller@example.com`;
const adminEmail = `autotest-${RUN}-admin@example.com`;

let carId = null;

// ---------------------------------------------------------

test("the server is running and sends security headers", async () => {
    const response = await visitor.get("/api/status");

    assert.equal(response.status, 200);
    assert.equal(response.data.success, true);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    assert.ok(response.headers.get("content-security-policy"));
});

test("unknown API routes return a JSON 404", async () => {
    const response = await visitor.get("/api/this-does-not-exist");

    assert.equal(response.status, 404);
    assert.equal(response.data.success, false);
});

test("unknown pages show the 404 page", async () => {
    const response = await visitor.get("/this-page-does-not-exist");

    assert.equal(response.status, 404);
    assert.ok(response.text.includes("404"));
});

test("the public car list only contains approved cars", async () => {
    const response = await visitor.get("/api/cars");

    assert.equal(response.status, 200);
    assert.ok(response.data.cars.every(car => car.status === "approved"));
});

test("registration refuses bad input", async () => {
    const shortPassword = await visitor.post("/api/auth/register", {
        name: "Autotest bad", email: `autotest-${RUN}-bad@example.com`, password: "short"
    });
    assert.equal(shortPassword.status, 400);

    const badEmail = await visitor.post("/api/auth/register", {
        name: "Autotest bad", email: "not-an-email", password: PASSWORD
    });
    assert.equal(badEmail.status, 400);
});

test("a seller can register and is logged in", async () => {
    await registerUser(sellerClient, "seller");

    const me = await sellerClient.get("/api/auth/me");

    assert.equal(me.data.user.email, sellerEmail);
});

test("registering the same email twice is refused", async () => {
    const response = await createClient().post("/api/auth/register", {
        name: "Autotest duplicate",
        email: sellerEmail,
        password: PASSWORD
    });

    assert.equal(response.status, 409);
});

test("a wrong password is refused", async () => {
    const response = await createClient().post("/api/auth/login", {
        email: sellerEmail,
        password: "WrongPassword999"
    });

    assert.equal(response.status, 401);
});

test("protected routes need a login", async () => {
    const routes = [
        ["post", "/api/cars"],
        ["get", "/api/my/cars"],
        ["get", "/api/messages"],
        ["get", "/api/favorites"],
        ["post", "/api/favorites/1"]
    ];

    for (const [method, url] of routes) {
        const response = await visitor[method](url);
        assert.equal(response.status, 401, `${method.toUpperCase()} ${url} should need a login`);
    }
});

test("requests from other websites are blocked", async () => {
    const fromOtherSite = await rawPost("/api/auth/login", { Origin: "https://evil.example" });
    assert.equal(fromOtherSite, 403);

    const fromHere = await rawPost("/api/auth/login", { Origin: BASE });
    assert.notEqual(fromHere, 403);
});

test("a seller can submit a listing, which starts as pending", async () => {
    const response = await sellerClient.post("/api/cars", listingForm());

    assert.equal(response.status, 201, response.data && response.data.message);
    assert.equal(response.data.status, "pending");

    carId = response.data.carId;
    assert.ok(carId > 0);
});

test("bad listing data and fake images are refused", async () => {
    const badYear = await sellerClient.post("/api/cars", listingForm({ year: "1500" }));
    assert.equal(badYear.status, 400);

    const fakeImage = await sellerClient.post("/api/cars", listingForm({}, "fake"));
    assert.equal(fakeImage.status, 400);
});

test("a pending listing is hidden from the public", async () => {
    const publicView = await visitor.get(`/api/cars/${carId}`);
    assert.equal(publicView.status, 404);

    const list = await visitor.get("/api/cars");
    assert.ok(!list.data.cars.some(car => car.id === carId));

    const ownerView = await sellerClient.get(`/api/cars/${carId}`);
    assert.equal(ownerView.status, 200);
    assert.equal(ownerView.data.car.status, "pending");
});

test("normal users cannot use admin routes", async () => {
    const response = await sellerClient.get("/api/admin/overview");

    assert.equal(response.status, 403);
});

test("an admin can approve a listing", async () => {
    await registerUser(adminClient, "admin");
    db.prepare("UPDATE users SET role = 'admin' WHERE email = ?").run(adminEmail);

    const overview = await adminClient.get("/api/admin/overview");
    assert.equal(overview.status, 200);

    const approve = await adminClient.post(`/api/admin/listings/${carId}/approve`);
    assert.equal(approve.status, 200);

    const publicView = await visitor.get(`/api/cars/${carId}`);
    assert.equal(publicView.status, 200);

    const list = await visitor.get("/api/cars");
    assert.ok(list.data.cars.some(car => car.id === carId));
});

test("a buyer can message the seller", async () => {
    const tooShort = await adminClient.post(`/api/cars/${carId}/messages`, { message: "hi" });
    assert.equal(tooShort.status, 400);

    const sent = await adminClient.post(`/api/cars/${carId}/messages`, {
        message: `Is this car still available? ${RUN}`
    });
    assert.equal(sent.status, 201);

    const unread = await sellerClient.get("/api/messages/unread-count");
    assert.equal(unread.data.count, 1);

    const inbox = await sellerClient.get("/api/messages");
    const message = inbox.data.messages.find(item => item.body.includes(RUN));
    assert.ok(message, "the message should be in the seller's inbox");

    const read = await sellerClient.patch(`/api/messages/${message.id}/read`);
    assert.equal(read.status, 200);

    const after = await sellerClient.get("/api/messages/unread-count");
    assert.equal(after.data.count, 0);
});

test("saved cars work", async () => {
    const save = await adminClient.post(`/api/favorites/${carId}`);
    assert.equal(save.status, 200);

    const ids = await adminClient.get("/api/favorites/ids");
    assert.ok(ids.data.ids.includes(carId));

    const list = await adminClient.get("/api/favorites");
    assert.ok(list.data.cars.some(car => car.id === carId));

    const remove = await adminClient.delete(`/api/favorites/${carId}`);
    assert.equal(remove.status, 200);

    const idsAfter = await adminClient.get("/api/favorites/ids");
    assert.ok(!idsAfter.data.ids.includes(carId));
});

test("editing a listing sends it back to review", async () => {
    const edit = await sellerClient.put(
        `/api/cars/${carId}`,
        listingForm({ title: `Autotest Corolla edited ${RUN}` }, null)
    );

    assert.equal(edit.status, 200, edit.data && edit.data.message);
    assert.equal(edit.data.status, "pending");

    const publicView = await visitor.get(`/api/cars/${carId}`);
    assert.equal(publicView.status, 404);
});

test("an admin can reject a listing with a reason", async () => {
    const noReason = await adminClient.post(`/api/admin/listings/${carId}/reject`, {});
    assert.equal(noReason.status, 400);

    const reject = await adminClient.post(`/api/admin/listings/${carId}/reject`, {
        reason: "Autotest rejection reason"
    });
    assert.equal(reject.status, 200);

    const mine = await sellerClient.get("/api/my/cars");
    const car = mine.data.cars.find(item => item.id === carId);

    assert.equal(car.status, "rejected");
    assert.equal(car.reject_reason, "Autotest rejection reason");
});

test("an admin can ban and unban a user", async () => {
    const seller = db.prepare("SELECT id FROM users WHERE email = ?").get(sellerEmail);

    const ban = await adminClient.post(`/api/admin/users/${seller.id}/ban`);
    assert.equal(ban.status, 200);

    // The banned person is logged out straight away
    const mine = await sellerClient.get("/api/my/cars");
    assert.equal(mine.status, 401);

    const login = await createClient().post("/api/auth/login", {
        email: sellerEmail,
        password: PASSWORD
    });
    assert.equal(login.status, 403);

    const unban = await adminClient.post(`/api/admin/users/${seller.id}/unban`);
    assert.equal(unban.status, 200);

    const loginAgain = await sellerClient.post("/api/auth/login", {
        email: sellerEmail,
        password: PASSWORD
    });
    assert.equal(loginAgain.status, 200);
});

test("an admin can delete a listing", async () => {
    const response = await adminClient.delete(`/api/admin/listings/${carId}`);
    assert.equal(response.status, 200);

    const gone = await adminClient.get(`/api/cars/${carId}`);
    assert.equal(gone.status, 404);
});

// ---------------------------------------------------------
// Clean up: remove every test account and everything it created

after(() => {
    const users = db.prepare(
        "SELECT id FROM users WHERE email LIKE 'autotest-%@example.com'"
    ).all();

    for (const { id } of users) {
        const cars = db.prepare("SELECT image FROM cars WHERE user_id = ?").all(id);

        for (const car of cars) {
            if (car.image && car.image.startsWith("uploads/")) {
                try {
                    fs.unlinkSync(path.join(__dirname, "..", "uploads", path.basename(car.image)));
                } catch (error) {
                    // The file was already removed
                }
            }
        }

        db.prepare(`
            DELETE FROM favorites
            WHERE user_id = ? OR car_id IN (SELECT id FROM cars WHERE user_id = ?)
        `).run(id, id);
        db.prepare("DELETE FROM messages WHERE sender_id = ? OR seller_id = ?").run(id, id);
        db.prepare("DELETE FROM cars WHERE user_id = ?").run(id);
        db.prepare("DELETE FROM users WHERE id = ?").run(id);
    }
});