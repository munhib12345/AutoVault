const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const session = require("express-session");
const bcrypt = require("bcrypt");
const multer = require("multer");
const db = require("./database");
const security = require("./security");

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const SESSION_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days
const isProduction = process.env.NODE_ENV === "production";

const FRONTEND_DIR = path.join(__dirname, "../frontend");

// Folder where uploaded car photos are saved
const UPLOAD_DIR = path.join(__dirname, "../uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Log unexpected problems instead of crashing silently
process.on("unhandledRejection", reason => {
    console.error("Unhandled promise rejection:", reason);
});

process.on("uncaughtException", error => {
    console.error("Uncaught exception:", error);
    process.exit(1);
});

// Security headers, CSRF protection and the general rate limit
security.setup(app);

// =========================================================
// DATABASE TABLES AND COLUMNS
// =========================================================

// Safer and faster when several things use the database at once
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone TEXT DEFAULT '',
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
`);

// Adds a column only if it is not there yet (safe to run every time)
function addColumnIfMissing(table, column, definition) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all().map(item => item.name);

    if (!columns.includes(column)) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
}

addColumnIfMissing("cars", "user_id", "INTEGER");
addColumnIfMissing("cars", "status", "TEXT NOT NULL DEFAULT 'approved'");
addColumnIfMissing("cars", "reject_reason", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("users", "is_banned", "INTEGER NOT NULL DEFAULT 0");

db.exec("CREATE INDEX IF NOT EXISTS idx_cars_user_id ON cars(user_id)");
db.exec("CREATE INDEX IF NOT EXISTS idx_cars_status ON cars(status)");

// =========================================================
// SESSIONS (stored in SQLite so logins survive restarts)
// =========================================================

class SQLiteSessionStore extends session.Store {
    constructor(database) {
        super();

        database.exec(`
            CREATE TABLE IF NOT EXISTS sessions (
                sid TEXT PRIMARY KEY,
                data TEXT NOT NULL,
                expires INTEGER NOT NULL
            )
        `);

        this.getStmt = database.prepare("SELECT data, expires FROM sessions WHERE sid = ?");
        this.setStmt = database.prepare("INSERT OR REPLACE INTO sessions (sid, data, expires) VALUES (?, ?, ?)");
        this.deleteStmt = database.prepare("DELETE FROM sessions WHERE sid = ?");
        this.cleanStmt = database.prepare("DELETE FROM sessions WHERE expires <= ?");

        setInterval(() => this.cleanStmt.run(Date.now()), 15 * 60 * 1000).unref();
    }

    get(sid, callback) {
        try {
            const row = this.getStmt.get(sid);

            if (!row || row.expires <= Date.now()) {
                return callback(null, null);
            }

            callback(null, JSON.parse(row.data));
        } catch (error) {
            callback(error);
        }
    }

    set(sid, sessionData, callback) {
        try {
            const expires = sessionData.cookie && sessionData.cookie.expires
                ? new Date(sessionData.cookie.expires).getTime()
                : Date.now() + SESSION_MAX_AGE;

            this.setStmt.run(sid, JSON.stringify(sessionData), expires);
            if (callback) callback(null);
        } catch (error) {
            if (callback) callback(error);
        }
    }

    touch(sid, sessionData, callback) {
        this.set(sid, sessionData, callback);
    }

    destroy(sid, callback) {
        try {
            this.deleteStmt.run(sid);
            if (callback) callback(null);
        } catch (error) {
            if (callback) callback(error);
        }
    }
}

// The secret signs the login cookie. On a live website, set the
// SESSION_SECRET setting. Otherwise one is created once and saved.
function getSessionSecret() {
    if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;

    if (isProduction) {
        console.warn("WARNING: SESSION_SECRET is not set. Set it in your .env file.");
    }

    const secretPath = path.join(__dirname, "../database/session-secret.txt");

    try {
        if (fs.existsSync(secretPath)) {
            const saved = fs.readFileSync(secretPath, "utf8").trim();
            if (saved) return saved;
        }
    } catch (error) {
        console.error("Could not read session secret:", error);
    }

    const secret = crypto.randomBytes(32).toString("hex");

    try {
        fs.writeFileSync(secretPath, secret, { mode: 0o600 });
    } catch (error) {
        console.error("Could not save session secret:", error);
    }

    return secret;
}

app.use(express.json({ limit: "50kb" }));
app.use(express.urlencoded({ extended: true, limit: "50kb" }));

app.use(session({
    name: "autovault.sid",
    secret: getSessionSecret(),
    store: new SQLiteSessionStore(db),
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: isProduction,   // on a live site this needs HTTPS
        maxAge: SESSION_MAX_AGE
    }
}));

// Browsers ask for /favicon.ico by themselves
app.get("/favicon.ico", (req, res) => {
    res.type("image/svg+xml").sendFile(path.join(FRONTEND_DIR, "favicon.svg"));
});

app.use(express.static(FRONTEND_DIR));

// Uploaded photos. "nosniff" stops browsers from guessing file types.
app.use("/uploads", express.static(UPLOAD_DIR, {
    setHeaders: res => res.setHeader("X-Content-Type-Options", "nosniff")
}));

// =========================================================
// OPTIONS FOR LISTINGS (the only values sellers may choose)
// =========================================================

const BRANDS = [
    "Audi", "BMW", "BYD", "Changan", "Daihatsu", "Haval", "Honda",
    "Hyundai", "Kia", "Lexus", "MG", "Mercedes-Benz", "Mitsubishi",
    "Nissan", "Proton", "Suzuki", "Toyota", "Other"
];

const CITIES = [
    "Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad",
    "Multan", "Peshawar", "Quetta", "Hyderabad", "Sialkot",
    "Gujranwala", "Other"
];

const TRANSMISSIONS = ["Automatic", "Manual"];
const FUELS = ["Petrol", "Diesel", "Hybrid", "Electric", "CNG"];

// A seller can have at most this many listings waiting for review
const MAX_PENDING_LISTINGS = 10;

// Allowed sort options. Only these exact SQL pieces can ever be used.
const SORT_OPTIONS = {
    newest: "created_at DESC, id DESC",
    price_asc: "price ASC",
    price_desc: "price DESC",
    year_desc: "year DESC",
    year_asc: "year ASC",
    mileage_asc: "mileage ASC"
};

// =========================================================
// HELPERS
// =========================================================

// A hash of a fake password, so login takes the same time
// whether or not the email exists.
const DUMMY_HASH = bcrypt.hashSync("autovault-dummy-password", 12);

// Only wrong passwords count against a visitor (10 per 15 minutes)
const loginLimiter = security.createLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: "Too many failed login attempts. Please try again in 15 minutes."
});

// Account creation: 30 per hour per visitor
const registerLimiter = security.createLimiter({
    windowMs: 60 * 60 * 1000,
    max: 30,
    message: "Too many accounts were created from this connection. Please try again later."
});

// Only send safe user fields to the browser (never the password hash)
function publicUser(user) {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        created_at: user.created_at
    };
}

// Starts a fresh session for a user (prevents session fixation)
function startSession(req, userId) {
    return new Promise((resolve, reject) => {
        req.session.regenerate(error => {
            if (error) return reject(error);

            req.session.userId = userId;

            req.session.save(saveError => {
                if (saveError) return reject(saveError);
                resolve();
            });
        });
    });
}

// Use on routes that need a logged-in user.
// Also logs out accounts that were banned or deleted.
function requireLogin(req, res, next) {
    const userId = req.session.userId;

    if (!userId) {
        return res.status(401).json({
            success: false,
            message: "Please log in to continue."
        });
    }

    const user = db.prepare(
        "SELECT id, is_banned FROM users WHERE id = ?"
    ).get(userId);

    if (!user || user.is_banned) {
        req.session.destroy(() => {});
        return res.status(401).json({
            success: false,
            message: "Your account is not available."
        });
    }

    next();
}

// Is this person an admin?
function isAdminUser(userId) {
    if (!userId) return false;

    const user = db.prepare("SELECT role FROM users WHERE id = ?").get(userId);
    return Boolean(user && user.role === "admin");
}

// ---------- Photo upload helpers ----------

const IMAGE_EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp"
};

const upload = multer({
    storage: multer.diskStorage({
        destination: (req, file, callback) => callback(null, UPLOAD_DIR),
        // Random file name, so nobody can guess or overwrite other files
        filename: (req, file, callback) => {
            callback(null, crypto.randomBytes(16).toString("hex") + IMAGE_EXTENSIONS[file.mimetype]);
        }
    }),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, callback) => {
        if (IMAGE_EXTENSIONS[file.mimetype]) {
            callback(null, true);
        } else {
            callback(new Error("INVALID_IMAGE_TYPE"));
        }
    }
});

// Checks the first bytes of the file to confirm it is really a JPG, PNG or WebP
function looksLikeImage(filePath) {
    try {
        const fileHandle = fs.openSync(filePath, "r");
        const bytes = Buffer.alloc(12);
        fs.readSync(fileHandle, bytes, 0, 12, 0);
        fs.closeSync(fileHandle);

        const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
        const isPng = bytes.subarray(0, 8).equals(
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        );
        const isWebp = bytes.toString("ascii", 0, 4) === "RIFF" &&
                       bytes.toString("ascii", 8, 12) === "WEBP";

        return isJpeg || isPng || isWebp;
    } catch (error) {
        return false;
    }
}

// Deletes a saved photo (only inside the uploads folder)
function removeUploadedImage(imagePath) {
    if (typeof imagePath !== "string" || !imagePath.startsWith("uploads/")) return;

    const fullPath = path.join(UPLOAD_DIR, path.basename(imagePath));

    fs.unlink(fullPath, error => {
        if (error && error.code !== "ENOENT") {
            console.error("Could not delete image:", error);
        }
    });
}

// Deletes the photo that was just uploaded (used when validation fails)
function discardUpload(req) {
    if (req.file) removeUploadedImage("uploads/" + req.file.filename);
}

// Runs the upload, then reports problems as friendly JSON messages
function handleImageUpload(req, res, next) {
    upload.single("image")(req, res, error => {
        if (error) {
            let message = "Unable to upload the image.";

            if (error.code === "LIMIT_FILE_SIZE") {
                message = "The image is too large (maximum 5 MB).";
            } else if (error.message === "INVALID_IMAGE_TYPE") {
                message = "Only JPG, PNG or WebP images are allowed.";
            }

            return res.status(400).json({ success: false, message });
        }

        if (req.file && !looksLikeImage(req.file.path)) {
            discardUpload(req);
            return res.status(400).json({
                success: false,
                message: "That file is not a valid image."
            });
        }

        next();
    });
}

// Checks and cleans the car form fields
function cleanCarInput(body) {
    const text = value => (typeof value === "string" ? value.trim() : "");

    const title = text(body.title);
    const brand = text(body.brand);
    const model = text(body.model);
    const condition = text(body.condition);
    const transmission = text(body.transmission);
    const fuel = text(body.fuel);
    const location = text(body.location);
    const description = text(body.description);
    const year = Number(text(body.year));
    const price = Number(text(body.price));
    const mileage = text(body.mileage) === "" ? 0 : Number(text(body.mileage));
    const maxYear = new Date().getFullYear() + 1;

    if (title.length < 3 || title.length > 100) {
        return { error: "Title must be 3 to 100 characters." };
    }
    if (!BRANDS.includes(brand)) {
        return { error: "Please choose a brand." };
    }
    if (model.length < 1 || model.length > 60) {
        return { error: "Please enter the model (up to 60 characters)." };
    }
    if (!Number.isInteger(year) || year < 1980 || year > maxYear) {
        return { error: `Year must be between 1980 and ${maxYear}.` };
    }
    if (!Number.isInteger(price) || price < 1 || price > 2000000000) {
        return { error: "Please enter a valid price in PKR." };
    }
    if (!Number.isInteger(mileage) || mileage < 0 || mileage > 2000000) {
        return { error: "Mileage must be a number between 0 and 2,000,000 km." };
    }
    if (!["New", "Used"].includes(condition)) {
        return { error: "Condition must be New or Used." };
    }
    if (!TRANSMISSIONS.includes(transmission)) {
        return { error: "Please choose a transmission." };
    }
    if (!FUELS.includes(fuel)) {
        return { error: "Please choose a fuel type." };
    }
    if (!CITIES.includes(location)) {
        return { error: "Please choose a city." };
    }
    if (description.length > 2000) {
        return { error: "Description must be 2000 characters or less." };
    }

    return {
        data: {
            title, brand, model, year, price, mileage,
            condition, transmission, fuel, location, description
        }
    };
}

// =========================================================
// STATUS AND OPTIONS
// =========================================================

app.get("/api/status", (req, res) => {
    res.json({
        success: true,
        message: "AutoVault backend is running!"
    });
});

// Values for the Sell Your Car form dropdowns
app.get("/api/options", (req, res) => {
    res.json({
        success: true,
        brands: BRANDS,
        cities: CITIES,
        transmissions: TRANSMISSIONS,
        fuels: FUELS
    });
});

// Brands that currently have live cars (for the homepage filter)
app.get("/api/brands", (req, res) => {
    try {
        const rows = db.prepare(`
            SELECT DISTINCT brand FROM cars
            WHERE brand != '' AND status = 'approved'
            ORDER BY brand COLLATE NOCASE
        `).all();

        res.json({
            success: true,
            brands: rows.map(row => row.brand)
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Unable to retrieve brands."
        });
    }
});

// Live numbers for the homepage (stats strip and brand tiles)
app.get("/api/stats", (req, res) => {
    try {
        const totals = db.prepare(`
            SELECT
                COUNT(*) AS cars,
                COUNT(DISTINCT CASE WHEN location != '' THEN location END) AS cities,
                COUNT(DISTINCT CASE WHEN brand != '' THEN brand END) AS brand_count
            FROM cars
            WHERE status = 'approved'
        `).get();

        const members = db.prepare("SELECT COUNT(*) AS total FROM users").get().total;

        const brands = db.prepare(`
            SELECT brand AS name, COUNT(*) AS count
            FROM cars
            WHERE brand != '' AND status = 'approved'
            GROUP BY brand
            ORDER BY count DESC, brand COLLATE NOCASE
            LIMIT 8
        `).all();

        res.json({
            success: true,
            cars: totals.cars,
            cities: totals.cities,
            brand_count: totals.brand_count,
            members,
            brands
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Unable to retrieve statistics."
        });
    }
});

// =========================================================
// AUTHENTICATION
// =========================================================

// Register a new account
app.post("/api/auth/register", registerLimiter.check, async (req, res) => {
    try {
        const body = req.body || {};

        const name = typeof body.name === "string" ? body.name.trim() : "";
        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        const phone = typeof body.phone === "string" ? body.phone.trim() : "";
        const password = typeof body.password === "string" ? body.password : "";

        if (name.length < 2 || name.length > 60) {
            return res.status(400).json({
                success: false,
                message: "Please enter your name (2 to 60 characters)."
            });
        }

        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid email address."
            });
        }

        if (phone !== "" && !/^[0-9+\-\s()]{7,20}$/.test(phone)) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid phone number or leave it empty."
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Password must be at least 8 characters."
            });
        }

        // bcrypt only uses the first 72 bytes of a password
        if (Buffer.byteLength(password, "utf8") > 72) {
            return res.status(400).json({
                success: false,
                message: "Password is too long (maximum 72 characters)."
            });
        }

        // The input looks fine, so this counts as one sign-up attempt
        registerLimiter.hit(req);

        const existing = db.prepare(
            "SELECT id FROM users WHERE email = ?"
        ).get(email);

        if (existing) {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists."
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        const result = db.prepare(`
            INSERT INTO users (name, email, phone, password_hash)
            VALUES (?, ?, ?, ?)
        `).run(name, email, phone, passwordHash);

        await startSession(req, Number(result.lastInsertRowid));

        const user = db.prepare(
            "SELECT * FROM users WHERE id = ?"
        ).get(result.lastInsertRowid);

        res.status(201).json({
            success: true,
            message: "Account created successfully!",
            user: publicUser(user)
        });

    } catch (error) {
        if (error && error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists."
            });
        }

        console.error(error);
        res.status(500).json({
            success: false,
            message: "Unable to create account."
        });
    }
});

// Log in
app.post("/api/auth/login", loginLimiter.check, async (req, res) => {
    try {
        const body = req.body || {};

        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        const password = typeof body.password === "string" ? body.password : "";

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Please enter your email and password."
            });
        }

        const user = db.prepare(
            "SELECT * FROM users WHERE email = ?"
        ).get(email);

        const passwordMatches = await bcrypt.compare(
            password,
            user ? user.password_hash : DUMMY_HASH
        );

        // Same message for "no such email" and "wrong password"
        if (!user || !passwordMatches) {
            loginLimiter.hit(req);

            return res.status(401).json({
                success: false,
                message: "Incorrect email or password."
            });
        }

        if (user.is_banned) {
            return res.status(403).json({
                success: false,
                message: "This account has been suspended."
            });
        }

        loginLimiter.reset(req);
        await startSession(req, user.id);

        res.json({
            success: true,
            message: "Logged in successfully!",
            user: publicUser(user)
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Unable to log in."
        });
    }
});

// Log out
app.post("/api/auth/logout", (req, res) => {
    req.session.destroy(error => {
        if (error) {
            console.error(error);
            return res.status(500).json({
                success: false,
                message: "Unable to log out."
            });
        }

        res.clearCookie("autovault.sid");
        res.json({
            success: true,
            message: "Logged out."
        });
    });
});

// Who is logged in right now? (user is null when nobody is)
app.get("/api/auth/me", (req, res) => {
    try {
        if (!req.session.userId) {
            return res.json({ success: true, user: null });
        }

        const user = db.prepare(
            "SELECT * FROM users WHERE id = ?"
        ).get(req.session.userId);

        res.json({
            success: true,
            user: user && !user.is_banned ? publicUser(user) : null
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Unable to check login status."
        });
    }
});

// =========================================================
// CARS
// =========================================================

// Get cars (only approved ones), with optional filters and sorting
// Example: /api/cars?q=civic&brand=Honda&location=Lahore&maxPrice=7000000&sort=price_asc
app.get("/api/cars", (req, res) => {
    try {
        const { q, brand, condition, location, maxPrice, sort } = req.query;

        // Visitors only ever see approved listings
        const conditions = ["status = 'approved'"];
        const values = [];

        // Keyword search: every word must match the title, brand or model
        if (q !== undefined && q !== "") {
            if (typeof q !== "string" || q.length > 60) {
                return res.status(400).json({
                    success: false,
                    message: "Search text is too long."
                });
            }

            const terms = q.trim().split(/\s+/).filter(Boolean).slice(0, 5);

            for (const term of terms) {
                // Make % and _ in the text act as normal characters
                const pattern = "%" + term.replace(/[\\%_]/g, "\\$&") + "%";

                conditions.push(
                    "(title LIKE ? ESCAPE '\\' OR brand LIKE ? ESCAPE '\\' OR model LIKE ? ESCAPE '\\')"
                );
                values.push(pattern, pattern, pattern);
            }
        }

        if (brand !== undefined && brand !== "") {
            if (typeof brand !== "string" || brand.trim().length > 50) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid brand."
                });
            }
            conditions.push("brand = ? COLLATE NOCASE");
            values.push(brand.trim());
        }

        if (condition !== undefined && condition !== "") {
            if (condition !== "New" && condition !== "Used") {
                return res.status(400).json({
                    success: false,
                    message: "Condition must be New or Used."
                });
            }
            conditions.push("condition = ?");
            values.push(condition);
        }

        if (location !== undefined && location !== "") {
            if (typeof location !== "string" || location.trim().length > 50) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid city."
                });
            }
            conditions.push("location = ? COLLATE NOCASE");
            values.push(location.trim());
        }

        if (maxPrice !== undefined && maxPrice !== "") {
            const priceNumber = Number(maxPrice);

            if (!Number.isFinite(priceNumber) || priceNumber < 0) {
                return res.status(400).json({
                    success: false,
                    message: "Maximum price must be a positive number."
                });
            }
            conditions.push("price <= ?");
            values.push(priceNumber);
        }

        let orderBy = SORT_OPTIONS.newest;

        if (sort !== undefined && sort !== "") {
            if (typeof sort !== "string" ||
                !Object.prototype.hasOwnProperty.call(SORT_OPTIONS, sort)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid sort option."
                });
            }
            orderBy = SORT_OPTIONS[sort];
        }

        const sql = "SELECT * FROM cars WHERE " + conditions.join(" AND ") +
                    " ORDER BY " + orderBy;

        const cars = db.prepare(sql).all(...values);

        res.json({
            success: true,
            count: cars.length,
            cars
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Unable to retrieve cars."
        });
    }
});

// Cities that currently have live cars (for the homepage filter)
app.get("/api/cities", (req, res) => {
    try {
        const rows = db.prepare(`
            SELECT DISTINCT location FROM cars
            WHERE location != '' AND status = 'approved'
            ORDER BY location COLLATE NOCASE
        `).all();

        res.json({
            success: true,
            cities: rows.map(row => row.location)
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Unable to retrieve cities."
        });
    }
});

// Cars that belong to the logged-in user (every status)
app.get("/api/my/cars", requireLogin, (req, res) => {
    try {
        const cars = db.prepare(
            "SELECT * FROM cars WHERE user_id = ? ORDER BY created_at DESC, id DESC"
        ).all(req.session.userId);

        res.json({
            success: true,
            count: cars.length,
            cars
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Unable to retrieve your listings."
        });
    }
});

// Get a single car (also returns seller info and saved status).
// Cars that are not approved can only be seen by their owner and by admins.
app.get("/api/cars/:id", (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({
                success: false,
                message: "Invalid car ID."
            });
        }

        const car = db.prepare(
            "SELECT * FROM cars WHERE id = ?"
        ).get(id);

        if (!car) {
            return res.status(404).json({
                success: false,
                message: "Car not found."
            });
        }

        const userId = req.session.userId || null;
        const isOwner = Boolean(userId && car.user_id === userId);

        if (car.status !== "approved" && !isOwner && !isAdminUser(userId)) {
            return res.status(404).json({
                success: false,
                message: "Car not found."
            });
        }

        // Seller details. The phone number is only shown to logged-in visitors.
        let seller = null;

        if (car.user_id) {
            const owner = db.prepare(
                "SELECT name, phone, created_at FROM users WHERE id = ?"
            ).get(car.user_id);

            if (owner) {
                seller = {
                    name: owner.name,
                    member_since: owner.created_at,
                    has_phone: Boolean(owner.phone),
                    phone: userId && owner.phone ? owner.phone : ""
                };
            }
        }

        const isFavorite = userId
            ? Boolean(db.prepare(
                "SELECT 1 FROM favorites WHERE user_id = ? AND car_id = ?"
            ).get(userId, id))
            : false;

        res.json({
            success: true,
            car,
            seller,
            logged_in: Boolean(userId),
            is_owner: isOwner,
            is_favorite: isFavorite
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Unable to retrieve car."
        });
    }
});

// Add a new car (logged-in users only).
// New listings wait for admin approval, unless an admin adds them.
app.post("/api/cars", requireLogin, handleImageUpload, (req, res) => {
    try {
        const { error, data } = cleanCarInput(req.body || {});

        if (error) {
            discardUpload(req);
            return res.status(400).json({ success: false, message: error });
        }

        const isAdmin = isAdminUser(req.session.userId);

        if (!isAdmin) {
            const waiting = db.prepare(
                "SELECT COUNT(*) AS total FROM cars WHERE user_id = ? AND status = 'pending'"
            ).get(req.session.userId).total;

            if (waiting >= MAX_PENDING_LISTINGS) {
                discardUpload(req);
                return res.status(429).json({
                    success: false,
                    message: `You already have ${MAX_PENDING_LISTINGS} listings waiting for review. Please wait until some are approved.`
                });
            }
        }

        const image = req.file ? "uploads/" + req.file.filename : "";
        const status = isAdmin ? "approved" : "pending";

        const result = db.prepare(`
            INSERT INTO cars (
                title, brand, model, year, price, mileage,
                condition, transmission, fuel, image,
                description, location, user_id, status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            data.title, data.brand, data.model, data.year, data.price,
            data.mileage, data.condition, data.transmission, data.fuel,
            image, data.description, data.location, req.session.userId, status
        );

        res.status(201).json({
            success: true,
            message: status === "approved"
                ? "Your car has been listed!"
                : "Your listing was submitted. It will appear on AutoVault once it has been reviewed.",
            status,
            carId: Number(result.lastInsertRowid)
        });

    } catch (error) {
        discardUpload(req);
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Unable to add car."
        });
    }
});

// Edit a car (only its owner). Edited listings are reviewed again.
app.put("/api/cars/:id", requireLogin, handleImageUpload, (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id < 1) {
            discardUpload(req);
            return res.status(400).json({
                success: false,
                message: "Invalid car ID."
            });
        }

        const car = db.prepare("SELECT * FROM cars WHERE id = ?").get(id);

        if (!car) {
            discardUpload(req);
            return res.status(404).json({
                success: false,
                message: "Car not found."
            });
        }

        if (car.user_id !== req.session.userId) {
            discardUpload(req);
            return res.status(403).json({
                success: false,
                message: "You can only edit your own listings."
            });
        }

        const { error, data } = cleanCarInput(req.body || {});

        if (error) {
            discardUpload(req);
            return res.status(400).json({ success: false, message: error });
        }

        // Keep the old photo unless a new one was uploaded
        const newImage = req.file ? "uploads/" + req.file.filename : null;

        // Admins stay approved. Everyone else goes back to "pending".
        const status = isAdminUser(req.session.userId) ? "approved" : "pending";

        db.prepare(`
            UPDATE cars SET
                title = ?, brand = ?, model = ?, year = ?, price = ?,
                mileage = ?, condition = ?, transmission = ?, fuel = ?,
                image = ?, description = ?, location = ?,
                status = ?, reject_reason = ''
            WHERE id = ? AND user_id = ?
        `).run(
            data.title, data.brand, data.model, data.year, data.price,
            data.mileage, data.condition, data.transmission, data.fuel,
            newImage || car.image, data.description, data.location,
            status, id, req.session.userId
        );

        // Remove the old photo file now that it has been replaced
        if (newImage) removeUploadedImage(car.image);

        res.json({
            success: true,
            message: status === "approved"
                ? "Listing updated!"
                : "Listing updated. It will be reviewed again before it appears.",
            status
        });

    } catch (error) {
        discardUpload(req);
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Unable to update listing."
        });
    }
});

// Delete a car (only its owner)
app.delete("/api/cars/:id", requireLogin, (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({
                success: false,
                message: "Invalid car ID."
            });
        }

        const car = db.prepare("SELECT * FROM cars WHERE id = ?").get(id);

        if (!car) {
            return res.status(404).json({
                success: false,
                message: "Car not found."
            });
        }

        if (car.user_id !== req.session.userId) {
            return res.status(403).json({
                success: false,
                message: "You can only delete your own listings."
            });
        }

        db.transaction(() => {
            db.prepare("DELETE FROM favorites WHERE car_id = ?").run(id);
            db.prepare("DELETE FROM cars WHERE id = ? AND user_id = ?")
                .run(id, req.session.userId);
        })();

        removeUploadedImage(car.image);

        res.json({
            success: true,
            message: "Listing deleted."
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Unable to delete listing."
        });
    }
});

// =========================================================
// SAVED CARS, MESSAGES AND THE ADMIN DASHBOARD
// =========================================================

require("./routes/favorites")(app, db, requireLogin);
require("./routes/messages")(app, db, requireLogin);
require("./routes/admin")(app, db, { requireLogin, removeUploadedImage });

// "Not found" answers and the error handler (must come last)
security.finish(app, FRONTEND_DIR);

app.listen(PORT, () => {
    console.log(`AutoVault running at http://localhost:${PORT}`);
});