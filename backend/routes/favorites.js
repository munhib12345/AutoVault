// Saved ("favourite") cars
module.exports = function registerFavoriteRoutes(app, db, requireLogin) {

    db.exec(`
        CREATE TABLE IF NOT EXISTS favorites (
            user_id INTEGER NOT NULL,
            car_id INTEGER NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (user_id, car_id)
        )
    `);

    function readCarId(req) {
        const id = Number(req.params.carId);
        return Number.isInteger(id) && id > 0 ? id : null;
    }

    // Full details of the saved cars, most recently saved first
    app.get("/api/favorites", requireLogin, (req, res) => {
        try {
            const cars = db.prepare(`
                SELECT cars.*
                FROM favorites
                JOIN cars ON cars.id = favorites.car_id
                                WHERE favorites.user_id = ? AND cars.status = 'approved'
                ORDER BY favorites.created_at DESC, cars.id DESC
            `).all(req.session.userId);

            res.json({ success: true, count: cars.length, cars });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                success: false,
                message: "Unable to retrieve saved cars."
            });
        }
    });

    // Only the IDs of saved cars (so cards can show filled hearts).
    // Works for visitors who are not logged in too.
    app.get("/api/favorites/ids", (req, res) => {
        try {
            if (!req.session.userId) {
                return res.json({ success: true, logged_in: false, ids: [] });
            }

            const rows = db.prepare(
                "SELECT car_id FROM favorites WHERE user_id = ?"
            ).all(req.session.userId);

            res.json({
                success: true,
                logged_in: true,
                ids: rows.map(row => row.car_id)
            });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                success: false,
                message: "Unable to retrieve saved cars."
            });
        }
    });

    // Save a car
    app.post("/api/favorites/:carId", requireLogin, (req, res) => {
        try {
            const carId = readCarId(req);

            if (!carId) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid car ID."
                });
            }

                        const car = db.prepare(
                "SELECT id FROM cars WHERE id = ? AND status = 'approved'"
            ).get(carId);

            if (!car) {
                return res.status(404).json({
                    success: false,
                    message: "Car not found."
                });
            }

            db.prepare(
                "INSERT OR IGNORE INTO favorites (user_id, car_id) VALUES (?, ?)"
            ).run(req.session.userId, carId);

            res.json({ success: true, message: "Car saved." });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                success: false,
                message: "Unable to save this car."
            });
        }
    });

    // Remove a saved car
    app.delete("/api/favorites/:carId", requireLogin, (req, res) => {
        try {
            const carId = readCarId(req);

            if (!carId) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid car ID."
                });
            }

            db.prepare(
                "DELETE FROM favorites WHERE user_id = ? AND car_id = ?"
            ).run(req.session.userId, carId);

            res.json({ success: true, message: "Car removed from saved cars." });

        } catch (error) {
            console.error(error);
            res.status(500).json({
                success: false,
                message: "Unable to remove this car."
            });
        }
    });
};