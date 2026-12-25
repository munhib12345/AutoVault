(function () {
    const grid = document.getElementById("favorites-grid");
    const countElement = document.getElementById("favorites-count");

    if (!grid) return;

    const PLACEHOLDER_IMAGE = "images/car-placeholder.svg";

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

    function updateCount() {
        const total = grid.querySelectorAll(".car-card").length;

        countElement.textContent = total === 0
            ? ""
            : `${total} saved ${total === 1 ? "car" : "cars"}`;
    }

    function showEmptyState() {
        grid.innerHTML = `
            <div class="no-results">
                You haven't saved any cars yet.<br>
                Tap the heart on a car to save it here.<br><br>
                <a href="index.html#featured" class="small-btn">Browse cars</a>
            </div>
        `;
        countElement.textContent = "";
    }

        const ICONS = {
        calendar: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>`,
        gauge: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-5"/></svg>`,
        gear: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/></svg>`,
        fuel: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M5 21h10M15 9h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3"/></svg>`
    };

        const ICONS = {
        calendar: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>`,
        gauge: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-5"/></svg>`,
        gear: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/></svg>`,
        fuel: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M5 21h10M15 9h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3"/></svg>`
    };

        const ICONS = {
        calendar: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>`,
        gauge: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-5"/></svg>`,
        gear: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/></svg>`,
        fuel: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M5 21h10M15 9h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3"/></svg>`
    };

    function cardHTML(car, index) {
        const badgeClass = car.condition === "New" ? "badge-new" : "badge-used";

        const specs = [
            { icon: ICONS.calendar, text: String(car.year) },
            { icon: ICONS.gauge, text: `${Number(car.mileage || 0).toLocaleString("en-US")} km` },
            { icon: ICONS.gear, text: car.transmission || "N/A" },
            { icon: ICONS.fuel, text: car.fuel || "N/A" }
        ];

        const specsHTML = specs
            .map(spec => `<li>${spec.icon}<span>${escapeHTML(spec.text)}</span></li>`)
            .join("");

        return `
            <article class="car-card" style="--i:${index}">
                <div class="car-image">
                    <img
                        src="${escapeHTML(car.image || PLACEHOLDER_IMAGE)}"
                        alt="${escapeHTML(car.title)}"
                        loading="lazy"
                        onerror="this.onerror=null;this.src='${PLACEHOLDER_IMAGE}'"
                    >
                    <span class="badge ${badgeClass}">${escapeHTML(car.condition)}</span>

                    <button type="button" class="fav-btn active"
                            data-fav="${Number(car.id)}"
                            aria-label="Remove from saved cars">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
                        </svg>
                    </button>
                </div>

                <div class="car-info">
                    <h3 class="car-title">${escapeHTML(car.title)}</h3>

                    <p class="car-price">${formatPrice(car.price)}</p>

                    <ul class="car-specs">${specsHTML}</ul>

                    <div class="car-footer">
                        <p class="car-location">
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z"/>
                            </svg>
                            <span>${escapeHTML(car.location || "Pakistan")}</span>
                        </p>

                        <button type="button" class="view-btn" data-view="${Number(car.id)}">
                            View
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
                        </button>
                    </div>
                </div>
            </article>
        `;
    }

    async function loadFavorites() {
        try {
            const response = await fetch("/api/favorites");

            if (response.status === 401) {
                window.location.href = "login.html";
                return;
            }

            const data = await response.json();

            if (!data.success) {
                throw new Error(data.message || "Unable to load saved cars");
            }

            if (data.cars.length === 0) {
                showEmptyState();
                return;
            }

            grid.innerHTML = data.cars.map(cardHTML).join("");
            updateCount();

        } catch (error) {
            console.error(error);
            grid.innerHTML = `<p class="grid-message">Unable to load your saved cars. Please refresh the page.</p>`;
        }
    }

    grid.addEventListener("click", async event => {
        const viewButton = event.target.closest("[data-view]");

        if (viewButton) {
            window.location.href = `car-details.html?id=${viewButton.dataset.view}`;
            return;
        }

        const heart = event.target.closest("[data-fav]");
        if (!heart) return;

        heart.disabled = true;

        try {
            const response = await fetch(`/api/favorites/${heart.dataset.fav}`, {
                method: "DELETE"
            });
            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Unable to remove");
            }

            const card = heart.closest(".car-card");
            card.classList.add("removing");

            setTimeout(() => {
                card.remove();

                if (grid.querySelectorAll(".car-card").length === 0) {
                    showEmptyState();
                } else {
                    updateCount();
                }
            }, 300);

        } catch (error) {
            console.error(error);
            heart.disabled = false;
        }
    });

    loadFavorites();
})();