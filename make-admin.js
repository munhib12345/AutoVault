const db = require("./backend/database");

const email = (process.argv[2] || "").trim().toLowerCase();

if (!email) {
    console.log("Usage: node make-admin.js your@email.com");
    process.exit(1);
}

const user = db.prepare("SELECT id, name, role FROM users WHERE email = ?").get(email);

if (!user) {
    console.log(`No account found for ${email}. Register on the website first.`);
    process.exit(1);
}

db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);

console.log(`${user.name} (${email}) is now an admin.`);