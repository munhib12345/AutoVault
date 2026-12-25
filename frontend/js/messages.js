(function () {
    const list = document.getElementById("messages-list");
    const countElement = document.getElementById("message-count");

    if (!list) return;

    function escapeHTML(value) {
        return String(value).replace(/[&<>"']/g, character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[character]);
    }

    function formatDateTime(value) {
        const date = new Date(String(value).replace(" ", "T") + "Z");

        if (isNaN(date.getTime())) return "";

        return date.toLocaleString("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    }

        function updateCount() {
        window.dispatchEvent(new Event("messages-changed"));
        const total = list.querySelectorAll(".message-card").length;
        const unread = list.querySelectorAll(".message-card.unread").length;

        if (total === 0) {
            countElement.textContent = "";
            return;
        }

        countElement.textContent =
            `${total} ${total === 1 ? "message" : "messages"}` +
            (unread > 0 ? ` · ${unread} new` : "");
    }

        function showEmptyState() {
        window.dispatchEvent(new Event("messages-changed"));
        list.innerHTML = `
            <div class="no-results">
                No messages yet.<br>
                When a buyer contacts you about one of your cars, it will appear here.
            </div>
        `;
        countElement.textContent = "";
    }

    function messageHTML(message, index) {
        const unread = !message.is_read;
        const title = escapeHTML(message.car_title || "A car");
        const phone = message.sender_phone || "";
        const callNumber = phone.replace(/[^0-9+]/g, "");

        return `
            <article class="message-card ${unread ? "unread" : ""}"
                     data-id="${Number(message.id)}" style="--i:${index}">

                <div class="message-top">
                    <div>
                        <p class="message-car">
                            ${message.car_exists
                                ? `About: <a href="car-details.html?id=${Number(message.car_id)}">${title}</a>`
                                : `About: ${title} (listing removed)`}
                        </p>
                        <h3>
                            ${escapeHTML(message.sender_name)}
                            ${unread ? `<span class="new-badge">New</span>` : ""}
                        </h3>
                    </div>
                    <span class="message-date">${escapeHTML(formatDateTime(message.created_at))}</span>
                </div>

                <p class="message-body">${escapeHTML(message.body)}</p>

                <div class="message-contact">
                    <a href="mailto:${escapeHTML(message.sender_email)}">${escapeHTML(message.sender_email)}</a>
                    ${phone ? `<a href="tel:${escapeHTML(callNumber)}">${escapeHTML(phone)}</a>` : ""}
                </div>

                <div class="message-actions">
                    ${unread ? `<button type="button" class="small-btn" data-read="${Number(message.id)}">Mark as read</button>` : ""}
                    <button type="button" class="small-btn danger" data-delete="${Number(message.id)}">Delete</button>
                </div>
            </article>
        `;
    }

    async function loadMessages() {
        try {
            const response = await fetch("/api/messages");

            if (response.status === 401) {
                window.location.href = "login.html";
                return;
            }

            const data = await response.json();

            if (!data.success) {
                throw new Error(data.message || "Unable to load messages");
            }

            if (data.messages.length === 0) {
                showEmptyState();
                return;
            }

            list.innerHTML = data.messages.map(messageHTML).join("");
            updateCount();

        } catch (error) {
            console.error(error);
            list.innerHTML = `<p class="grid-message">Unable to load your messages. Please refresh the page.</p>`;
        }
    }

    list.addEventListener("click", async event => {
        const readButton = event.target.closest("[data-read]");
        const deleteButton = event.target.closest("[data-delete]");
        const button = readButton || deleteButton;

        if (!button) return;

        const card = button.closest(".message-card");

        if (deleteButton && !window.confirm("Delete this message? This cannot be undone.")) {
            return;
        }

        button.disabled = true;

        try {
            const id = readButton ? button.dataset.read : button.dataset.delete;

            const response = await fetch(
                readButton ? `/api/messages/${id}/read` : `/api/messages/${id}`,
                { method: readButton ? "PATCH" : "DELETE" }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Something went wrong");
            }

            if (readButton) {
                card.classList.remove("unread");

                const badge = card.querySelector(".new-badge");
                if (badge) badge.remove();

                button.remove();
                updateCount();
                return;
            }

            card.classList.add("removing");

            setTimeout(() => {
                card.remove();

                if (list.querySelectorAll(".message-card").length === 0) {
                    showEmptyState();
                } else {
                    updateCount();
                }
            }, 350);

        } catch (error) {
            console.error(error);
            window.alert(error.message || "Something went wrong.");
            button.disabled = false;
        }
    });

    loadMessages();
})();