// Admin dashboard: review listings and manage users
module.exports = function registerAdminRoutes(app, db, helpers) {
    const { requireLogin, removeUploadedImage } = helpers;

    // Only logged-in admins can use these routes
    function requireAdmin(req, res, next) {
        requireLogin(req, res, () => {
            const user = db.prepare(
                "SELECT role FROM users WHERE id = ?"
            ).get(req.session.userId);

            if (!user || user.role !== "admin") {
                return res.status(403).json({
                    success: false,
                    message: "Admin access required."
                });
            }

            next();
        });
    }

    function readId(value) {
        const id = Number(value);
        return Number.isInteger(id) && id > 0 ? id : null;
    }

    function likePattern(term) {
        return "%" + term.replace(/[\\%_]/g, "\\$&") + "%";
    }

    // ---------- Overview numbers ----------

    app.get("/api/admin/overview", requireAdmin, (req, res) => {
        try {
            const cars = db.prepare(`
                SELECT
                    COUNT(*) AS total,
                    COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending,
                    COALESCE(SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END), 0) AS approved,
                    COALESCE(SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END), 0) AS rejected
                FROM cars
            `).get();

            const users = db.prepare(`
                SELECT
                    COUNT(*) AS total,
                    COALESCE(SUM(CASE WHEN is_banned = 1 THEN 1 ELSE 0 END), 0) AS banned,
                    COALESCE(SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END), 0) AS admins
                FROM users
            `).get();

            res.json({ success: true, cars, users });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                success: false,
                message: "Unable to load the overview."
            });
        }
    });

    // ---------- Listings ----------

    app.get("/api/admin/listings", requireAdmin, (req, res) => {
        try {
            const status = typeof req.query.status === "string" ? req.query.status : "pending";

            if (!["pending", "approved", "rejected", "all"].includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid status."
                });
            }

            const search = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 60) : "";

            const conditions = [];
            const values = [];

            if (status !== "all") {
                conditions.push("cars.status = ?");
                values.push(status);
            }

            for (const term of search.split(/\s+/).filter(Boolean).slice(0, 5)) {
                const pattern = likePattern(term);

                conditions.push(`(
                    cars.title LIKE ? ESCAPE '\\' OR cars.brand LIKE ? ESCAPE '\\' OR
                    cars.model LIKE ? ESCAPE '\\' OR users.name LIKE ? ESCAPE '\\' OR
                    users.email LIKE ? ESCAPE '\\'
                )`);
                values.push(pattern, pattern, pattern, pattern, pattern);
            }

            const where = conditions.length > 0 ? "WHERE " + conditions.join(" AND ") : "";

            const listings = db.prepare(`
                SELECT
                    cars.id, cars.title, cars.brand, cars.model, cars.year,
                    cars.price, cars.mileage, cars.condition, cars.location,
                    cars.image, cars.status, cars.reject_reason,
                    cars.created_at, cars.user_id,
                    users.name AS seller_name, users.email AS seller_email
                FROM cars
                LEFT JOIN users ON users.id = cars.user_id
                ${where}
                ORDER BY CASE cars.status WHEN 'pending' THEN 0 ELSE 1 END,
                         cars.created_at DESC, cars.id DESC
                LIMIT 200
            `).all(...values);

            res.json({ success: true, count: listings.length, listings });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                success: false,
                message: "Unable to load listings."
            });
        }
    });

    app.post("/api/admin/listings/:id/approve", requireAdmin, (req, res) => {
        try {
            const id = readId(req.params.id);

            if (!id) {
                return res.status(400).json({ success: false, message: "Invalid listing ID." });
            }

            const result = db.prepare(
                "UPDATE cars SET status = 'approved', reject_reason = '' WHERE id = ?"
            ).run(id);

            if (result.changes === 0) {
                return res.status(404).json({ success: false, message: "Listing not found." });
            }

            res.json({ success: true, message: "Listing approved." });

        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, message: "Unable to approve the listing." });
        }
    });

    app.post("/api/admin/listings/:id/reject", requireAdmin, (req, res) => {
        try {
            const id = readId(req.params.id);

            if (!id) {
                return res.status(400).json({ success: false, message: "Invalid listing ID." });
            }

            const reason = req.body && typeof req.body.reason === "string"
                ? req.body.reason.trim()
                : "";

            if (reason.length < 3 || reason.length > 200) {
                return res.status(400).json({
                    success: false,
                    message: "Please give a reason (3 to 200 characters)."
                });
            }

            const result = db.prepare(
                "UPDATE cars SET status = 'rejected', reject_reason = ? WHERE id = ?"
            ).run(reason, id);

            if (result.changes === 0) {
                return res.status(404).json({ success: false, message: "Listing not found." });
            }

            res.json({ success: true, message: "Listing rejected." });

        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, message: "Unable to reject the listing." });
        }
    });

    app.delete("/api/admin/listings/:id", requireAdmin, (req, res) => {
        try {
            const id = readId(req.params.id);

            if (!id) {
                return res.status(400).json({ success: false, message: "Invalid listing ID." });
            }

            const car = db.prepare("SELECT id, image FROM cars WHERE id = ?").get(id);

            if (!car) {
                return res.status(404).json({ success: false, message: "Listing not found." });
            }

            db.transaction(() => {
                db.prepare("DELETE FROM favorites WHERE car_id = ?").run(id);
                db.prepare("DELETE FROM cars WHERE id = ?").run(id);
            })();

            removeUploadedImage(car.image);

            res.json({ success: true, message: "Listing deleted." });

        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, message: "Unable to delete the listing." });
        }
    });

    // ---------- Users ----------

    app.get("/api/admin/users", requireAdmin, (req, res) => {
        try {
            const search = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 60) : "";

            const conditions = [];
            const values = [];

            for (const term of search.split(/\s+/).filter(Boolean).slice(0, 5)) {
                const pattern = likePattern(term);

                conditions.push("(users.name LIKE ? ESCAPE '\\' OR users.email LIKE ? ESCAPE '\\')");
                values.push(pattern, pattern);
            }

            const where = conditions.length > 0 ? "WHERE " + conditions.join(" AND ") : "";

            const users = db.prepare(`
                SELECT
                    users.id, users.name, users.email, users.phone,
                    users.role, users.is_banned, users.created_at,
                    (SELECT COUNT(*) FROM cars WHERE cars.user_id = users.id) AS listing_count
                FROM users
                ${where}
                ORDER BY users.created_at DESC, users.id DESC
                LIMIT 200
            `).all(...values);

            res.json({ success: true, count: users.length, users });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                success: false,
                message: "Unable to load users."
            });
        }
    });

    // Finds the user an admin action is about (sends the error itself if needed)
    function loadTarget(req, res) {
        const id = readId(req.params.id);

        if (!id) {
            res.status(400).json({ success: false, message: "Invalid user ID." });
            return null;
        }

        const user = db.prepare(
            "SELECT id, name, role, is_banned FROM users WHERE id = ?"
        ).get(id);

        if (!user) {
            res.status(404).json({ success: false, message: "User not found." });
            return null;
        }

        return user;
    }

    app.post("/api/admin/users/:id/ban", requireAdmin, (req, res) => {
        try {
            const target = loadTarget(req, res);
            if (!target) return;

            if (target.id === req.session.userId) {
                return res.status(400).json({ success: false, message: "You cannot ban yourself." });
            }

            if (target.role === "admin") {
                return res.status(400).json({
                    success: false,
                    message: "Remove this person's admin rights before banning them."
                });
            }

            db.prepare("UPDATE users SET is_banned = 1 WHERE id = ?").run(target.id);

            res.json({ success: true, message: `${target.name} has been banned.` });

        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, message: "Unable to ban this user." });
        }
    });

    app.post("/api/admin/users/:id/unban", requireAdmin, (req, res) => {
        try {
            const target = loadTarget(req, res);
            if (!target) return;

            db.prepare("UPDATE users SET is_banned = 0 WHERE id = ?").run(target.id);

            res.json({ success: true, message: `${target.name} has been unbanned.` });

        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, message: "Unable to unban this user." });
        }
    });

    app.post("/api/admin/users/:id/make-admin", requireAdmin, (req, res) => {
        try {
            const target = loadTarget(req, res);
            if (!target) return;

            if (target.is_banned) {
                return res.status(400).json({
                    success: false,
                    message: "Unban this user before making them an admin."
                });
            }

            db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(target.id);

            res.json({ success: true, message: `${target.name} is now an admin.` });

        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, message: "Unable to update this user." });
        }
    });

    app.post("/api/admin/users/:id/remove-admin", requireAdmin, (req, res) => {
        try {
            const target = loadTarget(req, res);
            if (!target) return;

            if (target.id === req.session.userId) {
                return res.status(400).json({
                    success: false,
                    message: "You cannot remove your own admin rights."
                });
            }

            db.prepare("UPDATE users SET role = 'user' WHERE id = ?").run(target.id);

            res.json({ success: true, message: `${target.name} is no longer an admin.` });

        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, message: "Unable to update this user." });
        }
    });

    // Deletes the account together with their listings, photos,
    // saved cars and messages
    app.delete("/api/admin/users/:id", requireAdmin, (req, res) => {
        try {
            const target = loadTarget(req, res);
            if (!target) return;

            if (target.id === req.session.userId) {
                return res.status(400).json({ success: false, message: "You cannot delete yourself." });
            }

            if (target.role === "admin") {
                return res.status(400).json({
                    success: false,
                    message: "Remove this person's admin rights before deleting the account."
                });
            }

            const cars = db.prepare(
                "SELECT id, image FROM cars WHERE user_id = ?"
            ).all(target.id);

            db.transaction(() => {
                db.prepare(`
                    DELETE FROM favorites
                    WHERE user_id = ? OR car_id IN (SELECT id FROM cars WHERE user_id = ?)
                `).run(target.id, target.id);

                db.prepare(
                    "DELETE FROM messages WHERE sender_id = ? OR seller_id = ?"
                ).run(target.id, target.id);

                db.prepare("DELETE FROM cars WHERE user_id = ?").run(target.id);
                db.prepare("DELETE FROM users WHERE id = ?").run(target.id);
            })();

            cars.forEach(car => removeUploadedImage(car.image));

            res.json({ success: true, message: `${target.name}'s account was deleted.` });

        } catch (error) {
            console.error(error);
            res.status(500).json({ success: false, message: "Unable to delete this user." });
        }
    });
};