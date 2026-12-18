const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const revealTargets = document.querySelectorAll(".reveal");
if (revealTargets.length) {
    if ("IntersectionObserver" in window && !prefersReducedMotion) {
        const observer = new IntersectionObserver(
            (entries, obs) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        const index = Array.from(revealTargets).indexOf(entry.target);
                        entry.target.style.transitionDelay = `${index * 120}ms`;
                        entry.target.classList.add("is-visible");
                        obs.unobserve(entry.target);
                    }
                });
            },
            { threshold: 0.2 }
        );
        revealTargets.forEach((target) => observer.observe(target));
    } else {
        revealTargets.forEach((target) => target.classList.add("is-visible"));
    }
}

const projectCards = document.querySelectorAll(".project-card");

const closeOtherCards = (activeCard) => {
    projectCards.forEach((card) => {
        if (card !== activeCard) {
            card.classList.remove("is-flipped");
            card.setAttribute("aria-pressed", "false");
        }
    });
};

projectCards.forEach((card) => {
    const toggleCard = () => {
        const isFlipped = card.classList.toggle("is-flipped");
        card.setAttribute("aria-pressed", String(isFlipped));
        if (isFlipped) {
            closeOtherCards(card);
        }
    };

    card.addEventListener("click", toggleCard);

    card.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            toggleCard();
        }
    });
});

document.addEventListener("click", (event) => {
    if (![...projectCards].some((card) => card.contains(event.target))) {
        closeOtherCards();
    }
});

const teamWheel = document.querySelector(".team-wheel");

if (teamWheel) {
    const teamMembers = Array.from(teamWheel.querySelectorAll(".team-member"));
    const activeName = document.querySelector("#team-active-name");
    const activeRole = document.querySelector("#team-active-role");
    const progress = document.querySelector("#team-progress");
    const progressFill = document.querySelector("#team-progress-fill");
    const previousButton = document.querySelector("[data-team-previous]");
    const nextButton = document.querySelector("[data-team-next]");
    let activeIndex = -1;
    let scrollFrame = null;

    const selectTeamMember = (index, shouldScroll = false) => {
        const member = teamMembers[index];
        if (!member) {
            return;
        }

        activeIndex = index;
        teamMembers.forEach((teamMember, memberIndex) => {
            const isActive = memberIndex === index;
            teamMember.classList.toggle("is-active", isActive);
            teamMember.setAttribute("aria-pressed", String(isActive));
        });

        activeName.textContent = member.dataset.teamName;
        activeRole.textContent = member.dataset.teamRole;
        progress.setAttribute("aria-valuenow", String(index + 1));
        progressFill.style.width = `${((index + 1) / teamMembers.length) * 100}%`;
        previousButton.disabled = index === 0;
        nextButton.disabled = index === teamMembers.length - 1;

        if (shouldScroll) {
            member.scrollIntoView({
                behavior: prefersReducedMotion ? "auto" : "smooth",
                block: "nearest",
                inline: "center",
            });
        }
    };

    const selectCenteredMember = () => {
        const wheelCenter = teamWheel.getBoundingClientRect().left + teamWheel.clientWidth / 2;
        const centeredIndex = teamMembers.reduce((closestIndex, member, index) => {
            const memberCenter = member.getBoundingClientRect().left + member.offsetWidth / 2;
            const closestCenter =
                teamMembers[closestIndex].getBoundingClientRect().left +
                teamMembers[closestIndex].offsetWidth / 2;
            return Math.abs(memberCenter - wheelCenter) < Math.abs(closestCenter - wheelCenter)
                ? index
                : closestIndex;
        }, 0);

        selectTeamMember(centeredIndex);
    };

    teamMembers.forEach((member, index) => {
        member.addEventListener("click", () => selectTeamMember(index, true));
    });

    teamWheel.addEventListener(
        "scroll",
        () => {
            if (scrollFrame !== null) {
                cancelAnimationFrame(scrollFrame);
            }
            scrollFrame = requestAnimationFrame(() => {
                scrollFrame = null;
                selectCenteredMember();
            });
        },
        { passive: true }
    );

    teamWheel.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
            return;
        }

        const direction = event.key === "ArrowRight" ? 1 : -1;
        const nextIndex = activeIndex + direction;
        if (nextIndex < 0 || nextIndex >= teamMembers.length) {
            return;
        }

        event.preventDefault();
        selectTeamMember(nextIndex, true);
        teamMembers[nextIndex].focus({ preventScroll: true });
    });

    previousButton.addEventListener("click", () => {
        selectTeamMember(activeIndex - 1, true);
    });
    nextButton.addEventListener("click", () => {
        selectTeamMember(activeIndex + 1, true);
    });

    const initialIndex = Math.floor((teamMembers.length - 1) / 2);
    selectTeamMember(initialIndex);
    const initialMember = teamMembers[initialIndex];
    const initialMemberCenter =
        initialMember.getBoundingClientRect().left + initialMember.offsetWidth / 2;
    const wheelCenter = teamWheel.getBoundingClientRect().left + teamWheel.clientWidth / 2;
    teamWheel.scrollLeft += initialMemberCenter - wheelCenter;
}

// Contact Form Email Integration
const contactForm = document.getElementById("contact-form");

if (contactForm) {
    contactForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const name = document.getElementById("name").value.trim();
        const email = document.getElementById("email").value.trim();
        const message = document.getElementById("message").value.trim();
        const businessType = document.getElementById("businessType").value;
        const service = document.getElementById("service").value;

        // Validate required fields
        if (!name || !email || !message) {
            alert("Please fill in all required fields (Name, Email, and Message).");
            return;
        }

        // Create the message payload with additional context
        const fullMessage = `
Business Type: ${businessType || "Not specified"}
Service Interest: ${service || "Not specified"}

Message:
${message}
        `.trim();

        const submitButton = contactForm.querySelector('button[type="submit"]');
        const originalButtonText = submitButton.textContent;

        try {
            submitButton.disabled = true;
            submitButton.textContent = "Sending...";

            const response = await fetch(
                "https://codecollective-email-server.vercel.app/send-email",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        name: name,
                        email: email,
                        message: fullMessage,
                    }),
                }
            );

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || "Failed to send email");
            }

            const result = await response.json();

            // Success message
            alert("Message sent successfully! We'll get back to you soon.");
            contactForm.reset();
            submitButton.textContent = "Message Sent ✓";

            // Reset button after 3 seconds
            setTimeout(() => {
                submitButton.textContent = originalButtonText;
                submitButton.disabled = false;
            }, 3000);
        } catch (error) {
            console.error("Error sending email:", error);
            alert(
                `Error sending message: ${error.message}. Please try again or contact us on WhatsApp.`
            );
            submitButton.textContent = originalButtonText;
            submitButton.disabled = false;
        }
    });
}
