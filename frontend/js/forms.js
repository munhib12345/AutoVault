(function () {
    // ---------- Show / Hide button on every password box ----------
    document.querySelectorAll('input[type="password"]').forEach(input => {
        const wrapper = document.createElement("div");
        wrapper.className = "password-field";

        input.parentNode.insertBefore(wrapper, input);
        wrapper.appendChild(input);

        const button = document.createElement("button");
        button.type = "button";
        button.className = "password-toggle";
        button.textContent = "Show";
        button.setAttribute("aria-label", "Show password");

        button.addEventListener("click", () => {
            const isHidden = input.type === "password";

            input.type = isHidden ? "text" : "password";
            button.textContent = isHidden ? "Hide" : "Show";
            button.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
        });

        wrapper.appendChild(button);
    });

    // ---------- Password strength meter (register page) ----------
    const registerPassword = document.getElementById("register-password");

    if (registerPassword) {
        const meter = document.createElement("div");
        meter.className = "strength";
        meter.dataset.level = "0";
        meter.innerHTML = `<div class="strength-bar"><span></span></div><p class="strength-text"></p>`;

        registerPassword.closest(".form-group").appendChild(meter);

        const label = meter.querySelector(".strength-text");
        const names = ["", "Weak", "Fair", "Good", "Strong"];

        function strength(password) {
            if (!password) return 0;
            if (password.length < 8) return 1;

            let points = 1;
            if (password.length >= 12) points++;
            if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points++;
            if (/\d/.test(password)) points++;
            if (/[^A-Za-z0-9]/.test(password)) points++;

            return Math.min(4, Math.max(1, points - 1));
        }

        registerPassword.addEventListener("input", () => {
            const level = strength(registerPassword.value);

            meter.dataset.level = String(level);
            label.textContent = level ? `Password strength: ${names[level]}` : "";
        });
    }

    // ---------- Price preview (sell page) ----------
    const priceInput = document.getElementById("f-price");

    if (priceInput) {
        const preview = document.createElement("p");
        preview.className = "form-hint price-preview";
        priceInput.insertAdjacentElement("afterend", preview);

        const update = () => {
            const value = Number(priceInput.value);

            preview.textContent = value > 0
                ? "Rs. " + value.toLocaleString("en-US")
                : "";
        };

        priceInput.addEventListener("input", update);
        update();
    }

    // ---------- Description counter (sell page) ----------
    const description = document.getElementById("f-description");

    if (description) {
        const counter = document.createElement("p");
        counter.className = "form-hint char-count";
        description.insertAdjacentElement("afterend", counter);

        const update = () => {
            counter.textContent = `${description.value.length} / ${description.maxLength}`;
        };

        description.addEventListener("input", update);

        // The edit page fills the box a moment after loading
        setTimeout(update, 600);
        update();
    }
})();