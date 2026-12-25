(function () {
    const form = document.getElementById("sell-form");
    if (!form) return;

    const errorBox = document.getElementById("form-error");
    const submitButton = document.getElementById("sell-submit");
    const titleElement = document.getElementById("sell-title");
    const subtitleElement = document.getElementById("sell-subtitle");
    const imageInput = document.getElementById("f-image");
    const imageHint = document.getElementById("image-hint");
    const previewBox = document.getElementById("image-preview");
    const previewImage = document.getElementById("image-preview-img");

    // If the address is sell.html?edit=5 we are editing car number 5
    const editId = Number(new URLSearchParams(window.location.search).get("edit")) || null;

    const originalButtonText = submitButton.textContent;

    async function getJSON(url) {
        const response = await fetch(url);
        let data = {};

        try {
            data = await response.json();
        } catch (error) {
            // The server did not send JSON
        }

        return { ok: response.ok && data.success === true, data };
    }

    function fillSelect(id, items) {
        const select = document.getElementById(id);

        items.forEach(item => {
            const option = document.createElement("option");
            option.value = item;
            option.textContent = item;
            select.appendChild(option);
        });
    }

    function showPreview(source) {
        previewImage.src = source;
        previewBox.hidden = false;
    }

    // Shows a message instead of the form (for example, no permission)
    function blockForm(message) {
        form.hidden = true;

        const note = document.createElement("p");
        note.className = "grid-message";
        note.textContent = message;
        form.insertAdjacentElement("afterend", note);

        const back = document.createElement("a");
        back.href = "my-listings.html";
        back.className = "auth-btn secondary";
        back.textContent = "Back to My Listings";
        note.insertAdjacentElement("afterend", back);
    }

    async function loadCarForEditing(user) {
        const { ok, data } = await getJSON(`/api/cars/${editId}`);

        if (!ok) {
            blockForm(data.message || "This listing could not be found.");
            return;
        }

        const car = data.car;

        if (car.user_id !== user.id) {
            blockForm("You can only edit your own listings.");
            return;
        }

        ["title", "brand", "model", "year", "price", "mileage",
         "condition", "transmission", "fuel", "location", "description"].forEach(field => {
            form.elements[field].value = car[field] ?? "";
        });

        document.title = "Edit Listing | AutoVault";
        subtitleElement.textContent = "EDIT LISTING";
        titleElement.textContent = "Edit your listing";
        submitButton.textContent = "Save Changes";
        imageHint.textContent = "Leave this empty to keep the current photo. JPG, PNG or WebP, up to 5 MB.";

        if (car.image) showPreview(car.image);
    }

    imageInput.addEventListener("change", () => {
        const file = imageInput.files[0];

        if (file) {
            showPreview(URL.createObjectURL(file));
        }
    });

    form.addEventListener("submit", async event => {
        event.preventDefault();
        errorBox.textContent = "";

        const file = imageInput.files[0];

        if (file) {
            if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
                errorBox.textContent = "Please choose a JPG, PNG or WebP image.";
                return;
            }

            if (file.size > 5 * 1024 * 1024) {
                errorBox.textContent = "The image is too large (maximum 5 MB).";
                return;
            }
        }

        const formData = new FormData(form);

        // No new photo chosen: do not send an empty file
        if (!file) formData.delete("image");

        submitButton.disabled = true;
        submitButton.textContent = editId ? "Saving..." : "Publishing...";

        try {
            const response = await fetch(editId ? `/api/cars/${editId}` : "/api/cars", {
                method: editId ? "PUT" : "POST",
                body: formData
            });

            let data = {};

            try {
                data = await response.json();
            } catch (error) {
                // The server did not send JSON
            }

            if (response.ok && data.success) {
                window.location.href = "my-listings.html";
                return;
            }

            if (response.status === 401) {
                window.location.href = "login.html";
                return;
            }

            errorBox.textContent = data.message || "Unable to save the listing.";

        } catch (error) {
            console.error(error);
            errorBox.textContent = "Something went wrong. Please try again.";
        }

        submitButton.disabled = false;
        submitButton.textContent = editId ? "Save Changes" : originalButtonText;
    });

    async function init() {
        const me = await getJSON("/api/auth/me");

        if (!me.data.user) {
            window.location.href = "login.html";
            return;
        }

        const options = await getJSON("/api/options");

        if (!options.ok) {
            errorBox.textContent = "Could not load the form options. Please refresh the page.";
            return;
        }

        fillSelect("f-brand", options.data.brands);
        fillSelect("f-location", options.data.cities);
        fillSelect("f-transmission", options.data.transmissions);
        fillSelect("f-fuel", options.data.fuels);

        if (editId) {
            await loadCarForEditing(me.data.user);
        }
    }

    init();
})();