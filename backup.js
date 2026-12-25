const fs = require("fs");
const path = require("path");
const db = require("./backend/database");

const backupDir = path.join(__dirname, "backups");
fs.mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const target = path.join(backupDir, `autovault-${stamp}.db`);

db.backup(target)
    .then(() => {
        console.log("Backup saved:", target);

        // Keep only the newest 14 backups
        const files = fs.readdirSync(backupDir)
            .filter(file => file.startsWith("autovault-") && file.endsWith(".db"))
            .sort();

        files.slice(0, Math.max(0, files.length - 14)).forEach(file => {
            fs.unlinkSync(path.join(backupDir, file));
        });
    })
    .catch(error => {
        console.error("Backup failed:", error);
        process.exit(1);
    });