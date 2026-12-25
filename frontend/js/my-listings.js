(function () {
    const list = document.getElementById("my-listings");
    const countElement = document.getElementById("listing-count");

    if (!list) return;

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
        const total = list.querySelectorAll(".my-listing").length;

        countElement.textContent = total === 0
            ? ""
            : `${total} ${total === 1 ? "listing" : "listings"}`;
    }

    function showEmptyState() {
        list.innerHTML = `
            <div class="no-results">
                You haven't listed any cars yet.<br><br>
                <a href="sell.html" class="small-btn">List your first car</a>
            </div>
        `;
        countElement.textContent = "";
    }

    function listingHTML(car, index) {
        return `
            <article class="my-listing" style="--i:${index}">
                <a href="car-details.html?id=${Number(car.id)}">
                    <img
                        src="${escapeHTML(car.image || PLACEHOLDER_IMAGE)}"
                        alt="${escapeHTML(car.title)}"
                        onerror="this.onerror=null;this.src='${PLACEHOLDER_IMAGE}'"
                    >
                </a>

                <div class="my-listing-info">
                                        <h3>${escapeHTML(car.title)}</h3>
                    ${car.status === "pending"
                        ? `<span class="status-badge pending">Pending review</span>`
                        : car.status === "rejected"
                            ? `<span class="status-badge rejected">Rejected</span>
                               <p class="reject-reason">Reason: ${escapeHTML(car.reject_reason || "Not specified")}. Edit your listing to submit it again.</p>`
                            : `<span class="status-badge approved">Live</span>`}
                    <p class="car-price">${formatPrice(car.price)}</p>
                    <p class="my-listing-meta">
                        ${escapeHTML(String(car.year))} ·
                        ${Number(car.mileage || 0).toLocaleString("en-US")} km ·
                        ${escapeHTML(car.condition)} ·
                        ${escapeHTML(car.location || "Pakistan")}
                    </p>
                </div>

                <div class="my-listing-actions">
                    <a href="car-details.html?id=${Number(car.id)}" class="small-btn">View</a>
                    <a href="sell.html?edit=${Number(car.id)}" class="small-btn">Edit</a>
                    <button type="button" class="small-btn danger"
                            data-delete="${Number(car.id)}"
                            data-title="${escapeHTML(car.title)}">Delete</button>
                </div>
            </article>
        `;
    }

    async function loadListings() {
        try {
            const me = await fetch("/api/auth/me");
            const meData = await me.json();

            if (!meData.user) {
                window.location.href = "login.html";
                return;
            }

            const response = await fetch("/api/my/cars");

            if (response.status === 401) {
                window.location.href = "login.html";
                return;
            }

            const data = await response.json();

            if (!data.success) {
                throw new Error(data.message || "Unable to load listings");
            }

            if (data.cars.length === 0) {
                showEmptyState();
                return;
            }

            list.innerHTML = data.cars.map(listingHTML).join("");
            updateCount();

        } catch (error) {
            console.error(error);
            list.innerHTML = `<p class="grid-message">Unable to load your listings. Please refresh the page.</p>`;
        }
    }

    // Delete button (one listener handles every row)
    list.addEventListener("click", async event => {
        const button = event.target.closest("[data-delete]");
        if (!button) return;

        const title = button.dataset.title;

        if (!window.confirm(`Delete "${title}"? This cannot be undone.`)) return;

        button.disabled = true;
        button.textContent = "Deleting...";

        try {
            const response = await fetch(`/api/cars/${button.dataset.delete}`, {
                method: "DELETE"
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Unable to delete");
            }

            const row = button.closest(".my-listing");
            row.classList.add("removing");

            setTimeout(() => {
                row.remove();

                if (list.querySelectorAll(".my-listing").length === 0) {
                    showEmptyState();
                } else {
                    updateCount();
                }
            }, 350);

        } catch (error) {
            console.error(error);
            window.alert(error.message || "Unable to delete the listing.");
            button.disabled = false;
            button.textContent = "Delete";
        }
    });

    loadListings();
})();