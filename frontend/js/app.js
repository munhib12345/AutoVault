// Tells the CSS that JavaScript is running (used by scroll animations)
document.documentElement.classList.add("js");

const PLACEHOLDER_IMAGE = "images/car-placeholder.svg";

const carContainer = document.querySelector(".car-grid");
const resultsInfo = document.getElementById("results-info");
const keywordFilter = document.getElementById("keyword-filter");
const brandFilter = document.getElementById("brand-filter");
const conditionFilter = document.getElementById("condition-filter");
const cityFilter = document.getElementById("city-filter");
const priceFilter = document.getElementById("price-filter");
const sortFilter = document.getElementById("sort-filter");
const searchButton = document.getElementById("search-btn");
const resetButton = document.getElementById("reset-btn");
const navbar = document.getElementById("navbar");
const menuToggle = document.getElementById("menu-toggle");

// Used to ignore old responses if the user clicks quickly
let latestRequest = 0;

// IDs of the cars the logged-in visitor has saved
let favoriteIds = new Set();

// Small icons used on the cards
const ICONS = {
    calendar: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>`,
    gauge: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-5"/></svg>`,
    gear: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/></svg>`,
    fuel: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M5 21h10M15 9h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3"/></svg>`
};

// Rs. 6,500,000
function formatPrice(value) {
    return "Rs. " + Number(value).toLocaleString("en-US");
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

// A small message at the bottom of the screen
function showToast(message) {
    const old = document.querySelector(".toast");
    if (old) old.remove();

    const toast = document.createElement("div");
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.textContent = message;
    document.body.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add("show"));

    setTimeout(() => {
        toast.classList.remove("show");
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

// ---------- Loading and showing cars ----------

// Grey animated placeholder cards shown while loading
function showSkeletons(count = 6) {
    if (!carContainer) return;

    carContainer.innerHTML = Array.from({ length: count }, () => `
        <div class="car-card skeleton">
            <div class="car-image"></div>
            <div class="car-info">
                <div class="sk-line w70"></div>
                <div class="sk-line w40"></div>
                <div class="sk-line w90"></div>
                <div class="sk-line w100"></div>
            </div>
        </div>
    `).join("");
}

// Loads cars from the backend. "filters" is optional.
async function loadCars(filters = {}) {
    const requestId = ++latestRequest;

    showSkeletons();
    if (resultsInfo) resultsInfo.textContent = "";

    try {
        const params = new URLSearchParams();

        if (filters.q) params.append("q", filters.q);
        if (filters.brand) params.append("brand", filters.brand);
        if (filters.condition) params.append("condition", filters.condition);
        if (filters.location) params.append("location", filters.location);
        if (filters.maxPrice) params.append("maxPrice", filters.maxPrice);
        if (filters.sort) params.append("sort", filters.sort);

        const isFiltered = Boolean(
            filters.q || filters.brand || filters.condition ||
            filters.location || filters.maxPrice
        );

        const queryString = params.toString();
        const url = queryString ? `/api/cars?${queryString}` : "/api/cars";

        const response = await fetch(url);
        const data = await response.json();

        // A newer search has started, so ignore this old result
        if (requestId !== latestRequest) return;

        if (!data.success) {
            throw new Error(data.message || "Unable to load cars");
        }

        displayCars(data.cars, isFiltered);

    } catch (error) {
        if (requestId !== latestRequest) return;

        console.error("Error loading cars:", error);

        if (carContainer) {
            carContainer.innerHTML =
                `<p class="grid-message">Unable to load car listings. Please try again.</p>`;
        }
    }
}

function carCardHTML(car, index) {
    const image = escapeHTML(car.image || PLACEHOLDER_IMAGE);
    const badgeClass = car.condition === "New" ? "badge-new" : "badge-used";
    const saved = favoriteIds.has(Number(car.id));

    // Always four details, so every card lines up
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
                    src="${image}"
                    alt="${escapeHTML(car.title)}"
                    loading="lazy"
                    onerror="this.onerror=null;this.src='${PLACEHOLDER_IMAGE}'"
                >
                <span class="badge ${badgeClass}">${escapeHTML(car.condition)}</span>

                <button type="button"
                        class="fav-btn ${saved ? "active" : ""}"
                        data-fav="${Number(car.id)}"
                        aria-pressed="${saved}"
                        aria-label="${saved ? "Remove from saved cars" : "Save this car"}">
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

                    <button type="button" class="view-btn" onclick="viewCar(${Number(car.id)})">
                        View
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
                    </button>
                </div>
            </div>
        </article>
    `;
}
// Shows the cars on the page. "isFiltered" tells us if a search was used.
function displayCars(cars, isFiltered) {
    if (!carContainer) return;

    if (cars.length === 0) {
        if (resultsInfo) resultsInfo.textContent = "";

        carContainer.innerHTML = isFiltered
            ? `<p class="no-results">No cars match your search. Try changing your filters or press Reset.</p>`
            : `<p class="no-results">No cars available at the moment.</p>`;
        return;
    }

    if (resultsInfo) {
        resultsInfo.textContent = isFiltered
            ? `${cars.length} ${cars.length === 1 ? "car" : "cars"} found`
            : `${cars.length} ${cars.length === 1 ? "car" : "cars"} available`;
    }

    carContainer.innerHTML = cars.map(carCardHTML).join("");
}

// ---------- Saved cars (hearts) ----------

async function loadFavoriteIds() {
    try {
        const response = await fetch("/api/favorites/ids");
        const data = await response.json();

        if (data.success) {
            favoriteIds = new Set(data.ids);
        }
    } catch (error) {
        console.error("Could not load saved cars:", error);
    }
}

function setFavoriteButton(button, saved) {
    button.classList.toggle("active", saved);
    button.setAttribute("aria-pressed", String(saved));
    button.setAttribute(
        "aria-label",
        saved ? "Remove from saved cars" : "Save this car"
    );
}

async function toggleFavorite(button) {
    const id = Number(button.dataset.fav);
    const wasSaved = favoriteIds.has(id);

    // Update the heart straight away, undo it if the server fails
    setFavoriteButton(button, !wasSaved);

    try {
        const response = await fetch(`/api/favorites/${id}`, {
            method: wasSaved ? "DELETE" : "POST"
        });

        // Not logged in (or the login has expired)
        if (response.status === 401) {
            window.location.href = "login.html";
            return;
        }

        let data = {};

        try {
            data = await response.json();
        } catch (error) {
            // The server did not send JSON
        }

        if (!response.ok || !data.success) {
            throw new Error(data.message || `Server error (${response.status})`);
        }

        if (wasSaved) {
            favoriteIds.delete(id);
        } else {
            favoriteIds.add(id);
        }

    } catch (error) {
        console.error(error);
        setFavoriteButton(button, wasSaved);
        showToast(error.message || "Could not update your saved cars.");
    }
}

// ---------- Filters ----------

function fillFilter(select, allLabel, items) {
    if (!select) return;

    const selected = select.value;

    select.innerHTML =
        `<option value="">${allLabel}</option>` +
        items.map(item =>
            `<option value="${escapeHTML(item)}">${escapeHTML(item)}</option>`
        ).join("");

    select.value = selected;
}

// Fills the brand and city dropdowns with values that really exist
async function loadFilterOptions() {
    try {
        const [brandsResponse, citiesResponse] = await Promise.all([
            fetch("/api/brands"),
            fetch("/api/cities")
        ]);

        const brands = await brandsResponse.json();
        const cities = await citiesResponse.json();

        if (brands.success) fillFilter(brandFilter, "All Brands", brands.brands);
        if (cities.success) fillFilter(cityFilter, "All Cities", cities.cities);

    } catch (error) {
        // If this fails, the original lists stay in place
        console.error("Could not load filter options:", error);
    }
}

function getCurrentFilters() {
    return {
        q: keywordFilter ? keywordFilter.value.trim() : "",
        brand: brandFilter.value,
        condition: conditionFilter.value,
        location: cityFilter ? cityFilter.value : "",
        maxPrice: priceFilter.value.trim(),
        sort: sortFilter.value
    };
}

// Keeps the filters in the web address, so Back from a car page
// returns to the same search
function syncURL(filters) {
    const params = new URLSearchParams();

    if (filters.q) params.set("q", filters.q);
    if (filters.brand) params.set("brand", filters.brand);
    if (filters.condition) params.set("condition", filters.condition);
    if (filters.location) params.set("location", filters.location);
    if (filters.maxPrice) params.set("maxPrice", filters.maxPrice);
    if (filters.sort && filters.sort !== "newest") params.set("sort", filters.sort);

    const query = params.toString();

    history.replaceState(
        null,
        "",
        window.location.pathname + (query ? "?" + query : "") + "#featured"
    );
}

// Fills the filter boxes from the web address (after Back or a reload)
function applyFiltersFromURL() {
    const params = new URLSearchParams(window.location.search);

    if (keywordFilter) keywordFilter.value = (params.get("q") || "").slice(0, 60);
    brandFilter.value = params.get("brand") || "";
    conditionFilter.value = params.get("condition") || "";
    if (cityFilter) cityFilter.value = params.get("location") || "";

    const maxPrice = params.get("maxPrice");
    priceFilter.value = maxPrice && !isNaN(Number(maxPrice)) ? maxPrice : "";

    const sort = params.get("sort");
    if (sort && Array.from(sortFilter.options).some(option => option.value === sort)) {
        sortFilter.value = sort;
    }
}

// Runs when the Search button is clicked
function handleSearch() {
    const filters = getCurrentFilters();

    if (filters.maxPrice !== "" &&
        (isNaN(Number(filters.maxPrice)) || Number(filters.maxPrice) < 0)) {
        if (resultsInfo) {
            resultsInfo.textContent = "Please enter a valid maximum price.";
        }
        return;
    }

    syncURL(filters);
    loadCars(filters);
}

// Runs when the Reset button is clicked
function handleReset() {
    if (keywordFilter) keywordFilter.value = "";
    brandFilter.value = "";
    conditionFilter.value = "";
    if (cityFilter) cityFilter.value = "";
    priceFilter.value = "";
    sortFilter.value = "newest";

    syncURL({});
    loadCars({ sort: "newest" });
}

function viewCar(id) {
    window.location.href = `car-details.html?id=${id}`;
}

// ---------- Homepage stats and brand tiles ----------

function animateCount(element, target) {
    const duration = 1200;
    const start = performance.now();

    function frame(now) {
        const progress = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);

        element.textContent = Math.round(target * eased).toLocaleString("en-US");

        if (progress < 1) requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
}

async function setupStats() {
    const statsGrid = document.getElementById("stats-grid");
    const brandGrid = document.getElementById("brand-grid");
    const brandsSection = document.getElementById("brands-section");

    try {
        const response = await fetch("/api/stats");
        const stats = await response.json();

        if (!stats.success) return;

        const values = {
            cars: stats.cars,
            cities: stats.cities,
            brands: stats.brand_count,
            members: stats.members
        };

        // Numbers count up when the strip scrolls into view
        if (statsGrid) {
            const numbers = statsGrid.querySelectorAll("[data-stat]");

            const runCounters = () => {
                numbers.forEach(element => {
                    animateCount(element, Number(values[element.dataset.stat] || 0));
                });
            };

            if ("IntersectionObserver" in window) {
                const observer = new IntersectionObserver((entries, obs) => {
                    if (entries.some(entry => entry.isIntersecting)) {
                        runCounters();
                        obs.disconnect();
                    }
                }, { threshold: 0.3 });

                observer.observe(statsGrid);
            } else {
                runCounters();
            }
        }

        // Brand tiles
        if (brandGrid && brandsSection && stats.brands.length > 0) {
            brandGrid.innerHTML = stats.brands.map((brand, index) => `
                <button type="button" class="brand-tile" data-brand="${escapeHTML(brand.name)}" style="--n:${index}">
                    <span class="brand-initial">${escapeHTML(brand.name.charAt(0).toUpperCase())}</span>
                    <strong>${escapeHTML(brand.name)}</strong>
                    <small>${Number(brand.count)} ${brand.count === 1 ? "car" : "cars"}</small>
                </button>
            `).join("");

            brandsSection.hidden = false;
        }

    } catch (error) {
        console.error("Could not load site stats:", error);
    }
}

// ---------- Page effects ----------

// Navbar changes style when scrolling, and works as a mobile menu
function setupNavbar() {
    if (!navbar) return;

    const progressBar = document.getElementById("scroll-progress");

    const updateNavbar = () => {
        navbar.classList.toggle("scrolled", window.scrollY > 20);

        if (progressBar) {
            const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
            const percent = maxScroll > 0 ? (window.scrollY / maxScroll) * 100 : 0;
            progressBar.style.width = percent + "%";
        }
    };

    updateNavbar();
    window.addEventListener("scroll", updateNavbar, { passive: true });

    if (menuToggle) {
        menuToggle.addEventListener("click", () => {
            const isOpen = navbar.classList.toggle("open");
            menuToggle.setAttribute("aria-expanded", String(isOpen));
        });
    }

    // Close the mobile menu after choosing a link
    navbar.querySelectorAll("nav a, .nav-buttons a").forEach(link => {
        link.addEventListener("click", () => {
            navbar.classList.remove("open");
            if (menuToggle) menuToggle.setAttribute("aria-expanded", "false");
        });
    });
}

// Fades sections in as they scroll into view
function setupRevealAnimations() {
    const items = document.querySelectorAll(".reveal, .reveal-group");

    if (!("IntersectionObserver" in window)) {
        items.forEach(item => item.classList.add("visible"));
        return;
    }

    const observer = new IntersectionObserver((entries, obs) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add("visible");
                obs.unobserve(entry.target);
            }
        });
    }, { threshold: 0.15 });

    items.forEach(item => observer.observe(item));
}

document.addEventListener("DOMContentLoaded", async () => {
    setupNavbar();
    setupRevealAnimations();
    showSkeletons();
    setupStats();

    if (searchButton) searchButton.addEventListener("click", handleSearch);
    if (resetButton) resetButton.addEventListener("click", handleReset);

    // Changing the sort order updates the list straight away
    if (sortFilter) sortFilter.addEventListener("change", handleSearch);

    // Pressing Enter in the search or price box also searches
    [keywordFilter, priceFilter].forEach(input => {
        if (!input) return;

        input.addEventListener("keydown", event => {
            if (event.key === "Enter") handleSearch();
        });
    });

    // Heart buttons on the cards (one listener handles every card)
    if (carContainer) {
        carContainer.addEventListener("click", event => {
            const button = event.target.closest(".fav-btn");
            if (button) toggleFavorite(button);
        });
    }

    // Brand tiles: show only that brand's cars
    const brandGrid = document.getElementById("brand-grid");

    if (brandGrid) {
        brandGrid.addEventListener("click", event => {
            const tile = event.target.closest("[data-brand]");
            if (!tile) return;

            if (keywordFilter) keywordFilter.value = "";
            conditionFilter.value = "";
            if (cityFilter) cityFilter.value = "";
            priceFilter.value = "";
            brandFilter.value = tile.dataset.brand;

            handleSearch();

            const featured = document.getElementById("featured");
            if (featured) featured.scrollIntoView({ behavior: "smooth" });
        });
    }

    await Promise.all([loadFilterOptions(), loadFavoriteIds()]);

    applyFiltersFromURL();
    loadCars(getCurrentFilters());
});