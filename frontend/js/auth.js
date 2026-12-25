(function () {
    // Login, register and profile pages have no other script,
    // so this file also runs their navbar (scroll effect + mobile menu).
    const isAuthPage = document.body.dataset.authPage === "true";

    function escapeHTML(value) {
        return String(value).replace(/[&<>"']/g, character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[character]);
    }

    async function getCurrentUser() {
        try {
            const response = await fetch("/api/auth/me");
            const data = await response.json();
            return data.user || null;
        } catch (error) {
            console.error("Could not check login status:", error);
            return null;
        }
    }

    async function postJSON(url, body) {
        const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });

        let data = {};

        try {
            data = await response.json();
        } catch (error) {
            // The server did not send JSON
        }

        return { ok: response.ok && data.success === true, data };
    }

    async function logout() {
        try {
            await fetch("/api/auth/logout", { method: "POST" });
        } catch (error) {
            console.error("Logout failed:", error);
        }

        window.location.href = "index.html";
    }

    // Changes the navbar buttons depending on whether someone is logged in
    function updateNavbar(user) {
        const loginLink = document.querySelector(".nav-buttons .login-btn");
        const sellLinks = document.querySelectorAll(".sell-btn, .cta-btn");

        if (!loginLink) return;

        if (user) {
            loginLink.textContent = user.name.split(" ")[0];
            loginLink.href = "profile.html";
                                    loginLink.title = "My profile";

            if (user.role === "admin") {
                const adminLink = document.createElement("a");
                adminLink.href = "admin.html";
                adminLink.className = "admin-link";
                adminLink.textContent = "Admin";
                loginLink.insertAdjacentElement("beforebegin", adminLink);
            }

            sellLinks.forEach(link => {
                link.href = "sell.html";
            });

            const logoutButton = document.createElement("button");
            logoutButton.type = "button";
            logoutButton.className = "logout-btn";
            logoutButton.textContent = "Logout";
            logoutButton.addEventListener("click", logout);

            loginLink.insertAdjacentElement("afterend", logoutButton);
        } else {
            loginLink.href = "login.html";
            sellLinks.forEach(link => {
                link.href = "login.html";
            });
        }
    }

    function setupNavbarBehavior() {
        const navbar = document.getElementById("navbar");
        const menuToggle = document.getElementById("menu-toggle");

        if (!navbar) return;

        const updateScroll = () => {
            navbar.classList.toggle("scrolled", window.scrollY > 20);
        };

        updateScroll();
        window.addEventListener("scroll", updateScroll, { passive: true });

        if (menuToggle) {
            menuToggle.addEventListener("click", () => {
                const isOpen = navbar.classList.toggle("open");
                menuToggle.setAttribute("aria-expanded", String(isOpen));
            });
        }
    }

    function setupLoginForm() {
        const form = document.getElementById("login-form");
        if (!form) return;

        const errorBox = document.getElementById("form-error");
        const submitButton = document.getElementById("auth-submit");

        form.addEventListener("submit", async event => {
            event.preventDefault();
            errorBox.textContent = "";

            const email = document.getElementById("login-email").value.trim();
            const password = document.getElementById("login-password").value;

            if (!email || !password) {
                errorBox.textContent = "Please enter your email and password.";
                return;
            }

            submitButton.disabled = true;
            submitButton.textContent = "Logging in...";

            try {
                const { ok, data } = await postJSON("/api/auth/login", { email, password });

                if (ok) {
                    window.location.href = "index.html";
                    return;
                }

                errorBox.textContent = data.message || "Unable to log in.";

            } catch (error) {
                console.error(error);
                errorBox.textContent = "Something went wrong. Please try again.";
            }

            submitButton.disabled = false;
            submitButton.textContent = "Log In";
        });
    }

    function setupRegisterForm() {
        const form = document.getElementById("register-form");
        if (!form) return;

        const errorBox = document.getElementById("form-error");
        const submitButton = document.getElementById("auth-submit");

        form.addEventListener("submit", async event => {
            event.preventDefault();
            errorBox.textContent = "";

            const name = document.getElementById("register-name").value.trim();
            const email = document.getElementById("register-email").value.trim();
            const phone = document.getElementById("register-phone").value.trim();
            const password = document.getElementById("register-password").value;
            const confirm = document.getElementById("register-confirm").value;

            if (name.length < 2) {
                errorBox.textContent = "Please enter your full name.";
                return;
            }

            if (!email) {
                errorBox.textContent = "Please enter your email address.";
                return;
            }

            if (password.length < 8) {
                errorBox.textContent = "Password must be at least 8 characters.";
                return;
            }

            if (password !== confirm) {
                errorBox.textContent = "The two passwords do not match.";
                return;
            }

            submitButton.disabled = true;
            submitButton.textContent = "Creating account...";

            try {
                const { ok, data } = await postJSON("/api/auth/register", {
                    name, email, phone, password
                });

                if (ok) {
                    window.location.href = "index.html";
                    return;
                }

                errorBox.textContent = data.message || "Unable to create account.";

            } catch (error) {
                console.error(error);
                errorBox.textContent = "Something went wrong. Please try again.";
            }

            submitButton.disabled = false;
            submitButton.textContent = "Create Account";
        });
    }

    function setupProfilePage(user) {
        const container = document.getElementById("profile-content");
        if (!container) return;

        if (!user) {
            window.location.href = "login.html";
            return;
        }

        let joined = "";
        const date = new Date(String(user.created_at).replace(" ", "T") + "Z");

        if (!isNaN(date.getTime())) {
            joined = date.toLocaleDateString("en-GB", {
                day: "numeric",
                month: "long",
                year: "numeric"
            });
        }

        document.title = `${user.name} | AutoVault`;

        container.innerHTML = `
            <div class="profile-avatar">${escapeHTML(user.name.charAt(0).toUpperCase())}</div>

            <p class="section-subtitle">MY ACCOUNT</p>
            <h1>${escapeHTML(user.name)}</h1>

            <div class="spec-grid">
                <div class="spec-item">
                    <span>Email</span>
                    <strong>${escapeHTML(user.email)}</strong>
                </div>
                <div class="spec-item">
                    <span>Phone</span>
                    <strong>${escapeHTML(user.phone || "Not provided")}</strong>
                </div>
                <div class="spec-item">
                    <span>Member since</span>
                    <strong>${escapeHTML(joined || "Today")}</strong>
                </div>
            </div>

            <div class="profile-actions">
                                                <a href="my-listings.html" class="auth-btn">My Listings</a>
                <a href="messages.html" class="auth-btn secondary">Messages</a>
                <a href="favorites.html" class="auth-btn secondary">Saved Cars</a>
                                <a href="sell.html" class="auth-btn secondary">Sell a Car</a>
                ${user.role === "admin" ? '<a href="admin.html" class="auth-btn secondary">Admin Dashboard</a>' : ""}
                <button type="button" class="auth-btn secondary" id="profile-logout">Log Out</button>
            </div>
        `;

        document.getElementById("profile-logout").addEventListener("click", logout);
    }

    async function init() {
        if (isAuthPage) setupNavbarBehavior();

        setupLoginForm();
        setupRegisterForm();

        const user = await getCurrentUser();

        // Someone who is already logged in does not need the login/register pages
        if (user && (document.getElementById("login-form") || document.getElementById("register-form"))) {
            window.location.href = "profile.html";
            return;
        }

        updateNavbar(user);
        setupProfilePage(user);
    }

    init();
})();