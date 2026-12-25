const detailsContainer = document.getElementById("car-details");
const navbar = document.getElementById("navbar");
const menuToggle = document.getElementById("menu-toggle");

const PLACEHOLDER_IMAGE = "images/car-placeholder.svg";

let currentCarId = null;
let isFavorite = false;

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
    if (!value) return "";

    // SQLite saves "2026-12-20 11:35:18" (UTC)
    const date = new Date(String(value).replace(" ", "T") + "Z");

    if (isNaN(date.getTime())) return "";

    return date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

function showMessage(message) {
    detailsContainer.innerHTML = `
        <div class="details-message">
            <p>${escapeHTML(message)}</p>
            <a href="index.html#featured">← Back to all cars</a>
        </div>
    `;
}

function specItem(label, value) {
    if (value === undefined || value === null || value === "") return "";

    return `
        <div class="spec-item">
            <span>${escapeHTML(label)}</span>
            <strong>${escapeHTML(String(value))}</strong>
        </div>
    `;
}

// 0300 1234567 -> 923001234567 (the format WhatsApp links need)
function phoneToWhatsApp(phone) {
    let digits = String(phone).replace(/\D/g, "");

    if (digits.startsWith("0")) digits = "92" + digits.slice(1);

    return /^92\d{10}$/.test(digits) ? digits : null;
}

const HEART_ICON = `
    <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
    </svg>
`;

// The seller box: owner view, seller info, phone buttons and message form
function sellerSectionHTML(car, data) {
    if (data.is_owner) {
        return `
            <div class="seller-box">
                <h3>This is your listing</h3>
                <p>Buyers can message you from this page. Check your inbox for new messages.</p>
                <a href="sell.html?edit=${Number(car.id)}" class="auth-btn">Edit Listing</a>
            </div>
        `;
    }

    const seller = data.seller;

    if (!seller) {
        return `
            <div class="seller-box">
                <h3>Seller information unavailable</h3>
                <p>This listing has no seller account, so it cannot receive messages.</p>
            </div>
        `;
    }

    const memberSince = formatDate(seller.member_since);

    let phoneHTML = "";

    if (seller.phone) {
        const whatsapp = phoneToWhatsApp(seller.phone);
        const callNumber = seller.phone.replace(/[^0-9+]/g, "");
        const whatsappText = encodeURIComponent(
            `Hi, I'm interested in your ${car.title} on AutoVault.`
        );

        phoneHTML = `
            <div class="contact-links">
                <a href="tel:${escapeHTML(callNumber)}" class="contact-link">Call ${escapeHTML(seller.phone)}</a>
                ${whatsapp ? `<a href="https://wa.me/${whatsapp}?text=${whatsappText}" target="_blank" rel="noopener noreferrer" class="contact-link whatsapp">WhatsApp</a>` : ""}
            </div>
        `;
    } else if (seller.has_phone) {
        phoneHTML = `<p>Log in to see the seller's phone number.</p>`;
    }

    const messageHTML = data.logged_in
        ? `
            <form id="contact-form" class="contact-form">
                <label for="contact-message">Message the seller</label>
                <textarea id="contact-message" maxlength="1000" required></textarea>
                <p class="form-error" id="contact-error" role="alert"></p>
                <p class="form-success" id="contact-success" role="status"></p>
                <button type="submit" class="auth-btn" id="contact-submit">Send Message</button>
            </form>
        `
        : `
            <p>Log in to message this seller.</p>
            <a href="login.html" class="auth-btn">Log In</a>
        `;

    return `
        <div class="seller-box">
            <div class="seller-head">
                <div class="seller-avatar">${escapeHTML(seller.name.charAt(0).toUpperCase())}</div>
                <div>
                    <h3>${escapeHTML(seller.name)}</h3>
                    ${memberSince ? `<p>Member since ${escapeHTML(memberSince)}</p>` : ""}
                </div>
            </div>

            ${phoneHTML}
            ${messageHTML}
        </div>
    `;
}

function displayCar(car, data) {
    document.title = `${car.title} | AutoVault`;

    currentCarId = Number(car.id);
    isFavorite = data.is_favorite;

    const badgeClass = car.condition === "New" ? "badge-new" : "badge-used";
    const listedOn = formatDate(car.created_at);

    detailsContainer.innerHTML = `
        <a href="index.html#featured" class="back-link">← Back to all cars</a>

        <div class="details-grid">

            <div class="details-image">
                <img
                    src="${escapeHTML(car.image || PLACEHOLDER_IMAGE)}"
                    alt="${escapeHTML(car.title)}"
                    onerror="this.onerror=null;this.src='${PLACEHOLDER_IMAGE}'"
                >
                <span class="badge ${badgeClass}">${escapeHTML(car.condition)}</span>
            </div>

            <div class="details-info">
                <p class="section-subtitle">${escapeHTML(String(car.brand).toUpperCase())}</p>
                <h1>${escapeHTML(car.title)}</h1>

                <p class="details-price">${formatPrice(car.price)}</p>

                <p class="details-location">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z"/>
                    </svg>
                    ${escapeHTML(car.location || "Pakistan")}
                </p>

                <div class="details-actions">
                    <button type="button" class="save-btn ${isFavorite ? "active" : ""}" id="save-btn">
                        ${HEART_ICON}
                        <span>${isFavorite ? "Saved" : "Save this car"}</span>
                    </button>
                </div>

                <div class="spec-grid">
                    ${specItem("Brand", car.brand)}
                    ${specItem("Model", car.model)}
                    ${specItem("Year", car.year)}
                    ${specItem("Mileage", Number(car.mileage || 0).toLocaleString("en-US") + " km")}
                    ${specItem("Condition", car.condition)}
                    ${specItem("Transmission", car.transmission)}
                    ${specItem("Fuel", car.fuel)}
                    ${specItem("City", car.location)}
                </div>

                <div class="details-description">
                    <h2>Description</h2>
                    <p>${escapeHTML(car.description || "No description provided.")}</p>
                </div>

                ${sellerSectionHTML(car, data)}

                ${listedOn ? `<p class="listed-date">Listed on ${escapeHTML(listedOn)}</p>` : ""}
            </div>

        </div>
    `;

    setupSaveButton(data.logged_in);
    setupContactForm(car);
}

function setupSaveButton(loggedIn) {
    const button = document.getElementById("save-btn");
    if (!button) return;

    button.addEventListener("click", async () => {
        if (!loggedIn) {
            window.location.href = "login.html";
            return;
        }

        button.disabled = true;

        try {
            const response = await fetch(`/api/favorites/${currentCarId}`, {
                method: isFavorite ? "DELETE" : "POST"
            });
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Unable to update saved cars");
            }

            isFavorite = !isFavorite;
            button.classList.toggle("active", isFavorite);
            button.querySelector("span").textContent = isFavorite ? "Saved" : "Save this car";

        } catch (error) {
            console.error(error);
        }

        button.disabled = false;
    });
}

function setupContactForm(car) {
    const form = document.getElementById("contact-form");
    if (!form) return;

    const textarea = document.getElementById("contact-message");
    const errorBox = document.getElementById("contact-error");
    const successBox = document.getElementById("contact-success");
    const submitButton = document.getElementById("contact-submit");

    textarea.value = `Hi, I'm interested in your ${car.title}. Is it still available?`;

    form.addEventListener("submit", async event => {
        event.preventDefault();
        errorBox.textContent = "";
        successBox.textContent = "";

        const message = textarea.value.trim();

        if (message.length < 10) {
            errorBox.textContent = "Please write at least 10 characters.";
            return;
        }

        submitButton.disabled = true;
        submitButton.textContent = "Sending...";

        try {
            const response = await fetch(`/api/cars/${currentCarId}/messages`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ message })
            });

            let result = {};

            try {
                result = await response.json();
            } catch (error) {
                // The server did not send JSON
            }

            if (response.status === 401) {
                window.location.href = "login.html";
                return;
            }

            if (response.ok && result.success) {
                successBox.textContent = result.message;
                textarea.disabled = true;
                submitButton.textContent = "Message sent";
                return;
            }

            errorBox.textContent = result.message || "Unable to send your message.";

        } catch (error) {
            console.error(error);
            errorBox.textContent = "Something went wrong. Please try again.";
        }

        submitButton.disabled = false;
        submitButton.textContent = "Send Message";
    });
}

async function loadCar() {
    const id = Number(new URLSearchParams(window.location.search).get("id"));

    if (!Number.isInteger(id) || id < 1) {
        showMessage("This car link is not valid.");
        return;
    }

    try {
        const response = await fetch(`/api/cars/${id}`);
        const data = await response.json();

        if (!response.ok || !data.success) {
            showMessage(data.message || "This car could not be found.");
            return;
        }

        displayCar(data.car, data);

    } catch (error) {
        console.error("Error loading car:", error);
        showMessage("Unable to load this car. Please try again.");
    }
}

// Navbar style on scroll + mobile menu
function setupNavbar() {
    if (!navbar) return;

    const updateNavbar = () => {
        navbar.classList.toggle("scrolled", window.scrollY > 20);
    };

    updateNavbar();
    window.addEventListener("scroll", updateNavbar, { passive: true });

    if (menuToggle) {
        menuToggle.addEventListener("click", () => {
            const isOpen = navbar.classList.toggle("open");
            menuToggle.setAttribute("aria-expanded", String(isOpen));
        });
    }
}

document.addEventListener("DOMContentLoaded", () => {
    setupNavbar();
    loadCar();
});