// Messages from buyers to sellers
module.exports = function registerMessageRoutes(app, db, requireLogin) {

    db.exec(`
        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            car_id INTEGER NOT NULL,
            car_title TEXT NOT NULL DEFAULT '',
            sender_id INTEGER NOT NULL,
            seller_id INTEGER NOT NULL,
            body TEXT NOT NULL,
            is_read INTEGER NOT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    db.exec("CREATE INDEX IF NOT EXISTS idx_messages_seller_id ON messages(seller_id)");

    function readId(value) {
        const id = Number(value);
        return Number.isInteger(id) && id > 0 ? id : null;
    }

    // A buyer sends a message about a car
    app.post("/api/cars/:id/messages", requireLogin, (req, res) => {
        try {
            const carId = readId(req.params.id);

            if (!carId) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid car ID."
                });
            }

                        const car = db.prepare(
                "SELECT id, title, user_id FROM cars WHERE id = ? AND status = 'approved'"
            ).get(carId);

            if (!car) {
                return res.status(404).json({
                    success: false,
                    message: "Car not found."
                });
            }

            if (!car.user_id) {
                return res.status(400).json({
                    success: false,
                    message: "This listing has no seller account, so it cannot receive messages."
                });
            }

            if (car.user_id === req.session.userId) {
                return res.status(400).json({
                    success: false,
                    message: "This is your own listing."
                });
            }

            const body = req.body && typeof req.body.message === "string"
                ? req.body.message.trim()
                : "";

            if (body.length < 10 || body.length > 1000) {
                return res.status(400).json({
                    success: false,
                    message: "Your message must be 10 to 1000 characters."
                });
            }

            // At most 10 messages per hour per person (stops spam)
            const recent = db.prepare(`
                SELECT COUNT(*) AS total FROM messages
                WHERE sender_id = ? AND created_at >= datetime('now', '-1 hour')
            `).get(req.session.userId).total;

            if (recent >= 10) {
                return res.status(429).json({
                    success: false,
                    message: "You have sent too many messages. Please try again later."
                });
            }

            db.prepare(`
                INSERT INTO messages (car_id, car_title, sender_id, seller_id, body)
                VALUES (?, ?, ?, ?, ?)
            `).run(car.id, car.title, req.session.userId, car.user_id, body);

            res.status(201).json({
                success: true,
                message: "Message sent! The seller will see it in their inbox."
            });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                success: false,
                message: "Unable to send your message."
            });
        }
    });
         // How many unread messages the seller has (for the bell icon)
    app.get("/api/messages/unread-count", requireLogin, (req, res) => {
        try {
            const row = db.prepare(
                "SELECT COUNT(*) AS total FROM messages WHERE seller_id = ? AND is_read = 0"
            ).get(req.session.userId);

            res.json({ success: true, count: row.total });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                success: false,
                message: "Unable to count messages."
            });
        }
    });
    // The seller's inbox
    app.get("/api/messages", requireLogin, (req, res) => {
        try {
            const messages = db.prepare(`
                SELECT
                    messages.id, messages.car_id, messages.car_title,
                    messages.body, messages.is_read, messages.created_at,
                    users.name AS sender_name,
                    users.email AS sender_email,
                    users.phone AS sender_phone,
                    cars.id AS car_exists
                FROM messages
                JOIN users ON users.id = messages.sender_id
                LEFT JOIN cars ON cars.id = messages.car_id
                WHERE messages.seller_id = ?
                ORDER BY messages.created_at DESC, messages.id DESC
            `).all(req.session.userId);

            res.json({
                success: true,
                count: messages.length,
                unread: messages.filter(message => !message.is_read).length,
                messages
            });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                success: false,
                message: "Unable to retrieve your messages."
            });
        }
    });

    // Mark a message as read
    app.patch("/api/messages/:id/read", requireLogin, (req, res) => {
        try {
            const id = readId(req.params.id);

            if (!id) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid message ID."
                });
            }

            const result = db.prepare(
                "UPDATE messages SET is_read = 1 WHERE id = ? AND seller_id = ?"
            ).run(id, req.session.userId);

            if (result.changes === 0) {
                return res.status(404).json({
                    success: false,
                    message: "Message not found."
                });
            }

            res.json({ success: true });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                success: false,
                message: "Unable to update the message."
            });
        }
    });

    // Delete a message
    app.delete("/api/messages/:id", requireLogin, (req, res) => {
        try {
            const id = readId(req.params.id);

            if (!id) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid message ID."
                });
            }

            const result = db.prepare(
                "DELETE FROM messages WHERE id = ? AND seller_id = ?"
            ).run(id, req.session.userId);

            if (result.changes === 0) {
                return res.status(404).json({
                    success: false,
                    message: "Message not found."
                });
            }

            res.json({ success: true });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                success: false,
                message: "Unable to delete the message."
            });
        }
    });
};