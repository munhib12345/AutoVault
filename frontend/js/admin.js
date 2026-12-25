(function () {
    const overviewGrid = document.getElementById("overview-grid");
    const listingsList = document.getElementById("listings-list");
    const usersList = document.getElementById("users-list");
    const usersCount = document.getElementById("users-count");
    const pendingCount = document.getElementById("pending-count");
    const listingSearch = document.getElementById("listing-search");
    const userSearch = document.getElementById("user-search");

    if (!overviewGrid) return;

    const PLACEHOLDER_IMAGE = "images/car-placeholder.svg";

    const state = {
        tab: "overview",
        status: "pending",
        listingQuery: "",
        userQuery: "",
        meId: null
    };

    function escapeHTML(value) {
        return String(value).replace(/[&<>"']/g, character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[character]);
    }

    function formatPrice(value) {
        return "Rs. " + Number(value).toLocaleString("en-US");
    }

    function formatDate(value) {
        const date = new Date(String(value).replace(" ", "T") + "Z");

        if (isNaN(date.getTime())) return "";

        return date.toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric"
        });
    }

    // Talks to the server. Sends people away if they are not allowed in.
    async function api(url, options) {
        const response = await fetch(url, options);

        let data = {};

        try {
            data = await response.json();
        } catch (error) {
            // The server did not send JSON
        }

        if (response.status === 401) {
            window.location.href = "login.html";
            throw new Error("Please log in.");
        }

        if (response.status === 403) {
            window.location.href = "index.html";
            throw new Error("Admin access required.");
        }

        if (!response.ok || !data.success) {
            throw new Error(data.message || `Server error (${response.status})`);
        }

        return data;
    }

    function postJSON(url, body) {
        return api(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body || {})
        });
    }

    // ---------- Tabs ----------

    function showTab(name) {
        state.tab = name;

        document.querySelectorAll(".tab-btn").forEach(button => {
            button.classList.toggle("active", button.dataset.tab === name);
        });

        ["overview", "listings", "users"].forEach(tab => {
            document.getElementById(`tab-${tab}`).hidden = tab !== name;
        });

        if (name === "overview") loadOverview();
        if (name === "listings") loadListings();
        if (name === "users") loadUsers();
    }

    // ---------- Overview ----------

    async function loadOverview() {
        try {
            const { cars, users } = await api("/api/admin/overview");

            const cards = [
                { label: "Pending review", value: cars.pending, go: "listings:pending", highlight: cars.pending > 0 },
                { label: "Live listings", value: cars.approved, go: "listings:approved" },
                { label: "Rejected", value: cars.rejected, go: "listings:rejected" },
                { label: "Total users", value: users.total, go: "users" },
                { label: "Admins", value: users.admins, go: "users" },
                { label: "Banned users", value: users.banned, go: "users" }
            ];

            overviewGrid.innerHTML = cards.map(card => `
                <button type="button" class="stat-card ${card.highlight ? "highlight" : ""}" data-go="${card.go}">
                    <span class="stat-number">${Number(card.value)}</span>
                    <span class="stat-label">${escapeHTML(card.label)}</span>
                </button>
            `).join("");

            pendingCount.hidden = cars.pending === 0;
            pendingCount.textContent = String(cars.pending);

        } catch (error) {
            console.error(error);
            overviewGrid.innerHTML = `<p class="grid-message">${escapeHTML(error.message)}</p>`;
        }
    }

    // ---------- Listings ----------

    function statusBadge(status) {
        const labels = { pending: "Pending", approved: "Live", rejected: "Rejected" };
        return `<span class="status-badge ${escapeHTML(status)}">${labels[status] || escapeHTML(status)}</span>`;
    }

    function listingHTML(car, index) {
        const seller = car.seller_name
            ? `${escapeHTML(car.seller_name)} (${escapeHTML(car.seller_email)})`
            : "No seller account";

        const approveButton = car.status !== "approved"
            ? `<button type="button" class="small-btn success" data-action="approve" data-id="${Number(car.id)}">Approve</button>`
            : "";

        const rejectButton = car.status !== "rejected"
            ? `<button type="button" class="small-btn danger" data-action="reject" data-id="${Number(car.id)}">Reject</button>`
            : "";

        return `
            <article class="my-listing" style="--i:${index}">
                <a href="car-details.html?id=${Number(car.id)}" target="_blank" rel="noopener">
                    <img
                        src="${escapeHTML(car.image || PLACEHOLDER_IMAGE)}"
                        alt="${escapeHTML(car.title)}"
                        onerror="this.onerror=null;this.src='${PLACEHOLDER_IMAGE}'"
                    >
                </a>

                <div class="my-listing-info">
                    <h3>${escapeHTML(car.title)}</h3>
                    ${statusBadge(car.status)}
                    <p class="car-price">${formatPrice(car.price)}</p>
                    <p class="my-listing-meta">
                        ${escapeHTML(String(car.year))} ·
                        ${Number(car.mileage || 0).toLocaleString("en-US")} km ·
                        ${escapeHTML(car.condition)} ·
                        ${escapeHTML(car.location || "Pakistan")}
                    </p>
                    <p class="my-listing-meta">Seller: ${seller} · Listed ${escapeHTML(formatDate(car.created_at))}</p>
                    ${car.status === "rejected" && car.reject_reason
                        ? `<p class="reject-reason">Reason: ${escapeHTML(car.reject_reason)}</p>`
                        : ""}
                </div>

                <div class="my-listing-actions wrap">
                    <a href="car-details.html?id=${Number(car.id)}" target="_blank" rel="noopener" class="small-btn">View</a>
                    ${approveButton}
                    ${rejectButton}
                    <button type="button" class="small-btn danger" data-action="delete" data-id="${Number(car.id)}" data-title="${escapeHTML(car.title)}">Delete</button>
                </div>
            </article>
        `;
    }

    async function loadListings() {
        listingsList.innerHTML = `<p class="grid-message">Loading listings...</p>`;

        try {
            const params = new URLSearchParams({ status: state.status });
            if (state.listingQuery) params.set("q", state.listingQuery);

            const { listings } = await api(`/api/admin/listings?${params}`);

            if (listings.length === 0) {
                listingsList.innerHTML = `<div class="no-results">No listings here.</div>`;
                return;
            }

            listingsList.innerHTML = listings.map(listingHTML).join("");

        } catch (error) {
            console.error(error);
            listingsList.innerHTML = `<p class="grid-message">${escapeHTML(error.message)}</p>`;
        }
    }

    // ---------- Users ----------

    function userHTML(user, index) {
        const isMe = user.id === state.meId;
        const isAdmin = user.role === "admin";

        let actions = `<span class="my-listing-meta">This is you</span>`;

        if (!isMe) {
            const buttons = [];

            if (isAdmin) {
                buttons.push(`<button type="button" class="small-btn" data-action="remove-admin" data-id="${user.id}" data-name="${escapeHTML(user.name)}">Remove admin</button>`);
            } else {
                if (!user.is_banned) {
                    buttons.push(`<button type="button" class="small-btn" data-action="make-admin" data-id="${user.id}" data-name="${escapeHTML(user.name)}">Make admin</button>`);
                    buttons.push(`<button type="button" class="small-btn danger" data-action="ban" data-id="${user.id}" data-name="${escapeHTML(user.name)}">Ban</button>`);
                } else {
                    buttons.push(`<button type="button" class="small-btn success" data-action="unban" data-id="${user.id}" data-name="${escapeHTML(user.name)}">Unban</button>`);
                }

                buttons.push(`<button type="button" class="small-btn danger" data-action="delete-user" data-id="${user.id}" data-name="${escapeHTML(user.name)}">Delete</button>`);
            }

            actions = buttons.join("");
        }

        return `
            <article class="my-listing" style="--i:${index}">
                <div class="seller-avatar">${escapeHTML(user.name.charAt(0).toUpperCase())}</div>

                <div class="my-listing-info">
                    <h3>
                        ${escapeHTML(user.name)}
                        ${isAdmin ? `<span class="role-badge">Admin</span>` : ""}
                        ${user.is_banned ? `<span class="status-badge rejected">Banned</span>` : ""}
                    </h3>
                    <p class="my-listing-meta">${escapeHTML(user.email)}${user.phone ? " · " + escapeHTML(user.phone) : ""}</p>
                    <p class="my-listing-meta">
                        ${Number(user.listing_count)} ${user.listing_count === 1 ? "listing" : "listings"} ·
                        Joined ${escapeHTML(formatDate(user.created_at))}
                    </p>
                </div>

                <div class="my-listing-actions wrap">${actions}</div>
            </article>
        `;
    }

    async function loadUsers() {
        usersList.innerHTML = `<p class="grid-message">Loading users...</p>`;

        try {
            const params = new URLSearchParams();
            if (state.userQuery) params.set("q", state.userQuery);

            const { users } = await api(`/api/admin/users?${params}`);

            usersCount.textContent = `${users.length} ${users.length === 1 ? "user" : "users"}`;

            if (users.length === 0) {
                usersList.innerHTML = `<div class="no-results">No users found.</div>`;
                return;
            }

            usersList.innerHTML = users.map(userHTML).join("");

        } catch (error) {
            console.error(error);
            usersList.innerHTML = `<p class="grid-message">${escapeHTML(error.message)}</p>`;
        }
    }

    // ---------- Actions ----------

    async function refreshAfterAction() {
        await Promise.all([
            state.tab === "users" ? loadUsers() : loadListings(),
            loadOverview()
        ]);
    }

    async function handleListingAction(button) {
        const id = button.dataset.id;
        const action = button.dataset.action;

        if (action === "approve") {
            await postJSON(`/api/admin/listings/${id}/approve`);

        } else if (action === "reject") {
            const reason = window.prompt(
                "Reason for rejecting this listing (the seller will see this):",
                "Photo or details do not meet our guidelines."
            );

            if (reason === null) return;

            await postJSON(`/api/admin/listings/${id}/reject`, { reason });

        } else if (action === "delete") {
            if (!window.confirm(`Delete "${button.dataset.title}" permanently? This cannot be undone.`)) return;

            await api(`/api/admin/listings/${id}`, { method: "DELETE" });
        }
    }

    async function handleUserAction(button) {
        const id = button.dataset.id;
        const action = button.dataset.action;
        const name = button.dataset.name;

        if (action === "ban") {
            if (!window.confirm(`Ban ${name}? They will be logged out and unable to log in.`)) return;
            await postJSON(`/api/admin/users/${id}/ban`);

        } else if (action === "unban") {
            await postJSON(`/api/admin/users/${id}/unban`);

        } else if (action === "make-admin") {
            if (!window.confirm(`Give ${name} full admin access?`)) return;
            await postJSON(`/api/admin/users/${id}/make-admin`);

        } else if (action === "remove-admin") {
            if (!window.confirm(`Remove admin access from ${name}?`)) return;
            await postJSON(`/api/admin/users/${id}/remove-admin`);

        } else if (action === "delete-user") {
            if (!window.confirm(`Delete ${name}'s account together with all their listings, saved cars and messages? This cannot be undone.`)) return;
            await api(`/api/admin/users/${id}`, { method: "DELETE" });
        }
    }

    async function onActionClick(event, handler) {
        const button = event.target.closest("[data-action]");
        if (!button) return;

        button.disabled = true;

        try {
            await handler(button);
        } catch (error) {
            console.error(error);
            window.alert(error.message || "Something went wrong.");
        }

        await refreshAfterAction();
    }

    function debounce(callback, delay) {
        let timer;

        return (...args) => {
            clearTimeout(timer);
            timer = setTimeout(() => callback(...args), delay);
        };
    }

    // ---------- Start ----------

    async function init() {
        try {
            const response = await fetch("/api/auth/me");
            const data = await response.json();

            if (!data.user) {
                window.location.href = "login.html";
                return;
            }

            if (data.user.role !== "admin") {
                window.location.href = "index.html";
                return;
            }

            state.meId = data.user.id;

        } catch (error) {
            console.error(error);
            window.location.href = "login.html";
            return;
        }

        document.querySelectorAll(".tab-btn").forEach(button => {
            button.addEventListener("click", () => showTab(button.dataset.tab));
        });

        document.getElementById("status-pills").addEventListener("click", event => {
            const pill = event.target.closest("[data-status]");
            if (!pill) return;

            state.status = pill.dataset.status;

            document.querySelectorAll("#status-pills .pill-btn").forEach(item => {
                item.classList.toggle("active", item === pill);
            });

            loadListings();
        });

        // Clicking a card on the overview jumps to the right tab
        overviewGrid.addEventListener("click", event => {
            const card = event.target.closest("[data-go]");
            if (!card) return;

            const [tab, status] = card.dataset.go.split(":");

            if (status) {
                state.status = status;

                document.querySelectorAll("#status-pills .pill-btn").forEach(item => {
                    item.classList.toggle("active", item.dataset.status === status);
                });
            }

            showTab(tab);
        });

        listingsList.addEventListener("click", event => onActionClick(event, handleListingAction));
        usersList.addEventListener("click", event => onActionClick(event, handleUserAction));

        listingSearch.addEventListener("input", debounce(() => {
            state.listingQuery = listingSearch.value.trim();
            loadListings();
        }, 300));

        userSearch.addEventListener("input", debounce(() => {
            state.userQuery = userSearch.value.trim();
            loadUsers();
        }, 300));

        loadOverview();
    }

    init();
})();