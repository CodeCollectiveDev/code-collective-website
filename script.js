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

    const initialIndex = 0;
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

const projectTrack = document.querySelector('#home-projects-track');
if (projectTrack) {
    const projectCards = Array.from(projectTrack.querySelectorAll('.home-project'));
    const position = document.querySelector('[data-project-position]');
    const step = () => projectCards[0].getBoundingClientRect().width + 16;
    const updatePosition = () => {
        const index = Math.min(projectCards.length, Math.round(projectTrack.scrollLeft / step()) + 1);
        position.textContent = `${index} / ${projectCards.length}`;
    };
    document.querySelector('[data-project-prev]').addEventListener('click', () => projectTrack.scrollBy({ left: -step(), behavior: 'smooth' }));
    document.querySelector('[data-project-next]').addEventListener('click', () => projectTrack.scrollBy({ left: step(), behavior: 'smooth' }));
    projectTrack.addEventListener('scroll', updatePosition, { passive: true });
    updatePosition();
}

const homeTeam = document.querySelector('#home-team-portraits');
if (homeTeam) {
    const groups = [
        [
            ['images/team/1.Joshua_Lobeni_Founder%20%26%20Chief%20Executive.jpeg', 'Joshua Lobeni, Founder and Chief Executive'],
            ['images/team/2.Patrick_Solomon_Chief%20Technical%20Officer.jpeg', 'Patrick Solomon, Chief Technical Officer'],
            ['images/team/3.Mike_Kamanga_%20CFO%20%26%20Full%20Stack%20Engineer.jpeg', 'Mike Kamanga, CFO and Full Stack Engineer'],
        ],
        [
            ['images/team/4.Deborah_Ndalahoma_Marketing.jpeg', 'Deborah Ndalahoma, Marketing'],
            ['images/team/5.Gilbert_Pondamali_Graphic%20Designer.jpeg', 'Gilbert Pondamali, Graphic Designer'],
            ['images/team/6.%20Fatsani_Chistime_Frontend%20Developer.jpeg', 'Fatsani Chistime, Frontend Developer'],
        ],
    ];
    let groupIndex = 0;
    const position = document.querySelector('[data-team-position]');
    const showGroup = (index) => {
        groupIndex = (index + groups.length) % groups.length;
        homeTeam.style.opacity = '0';
        window.setTimeout(() => {
            homeTeam.replaceChildren(...groups[groupIndex].map(([src, alt]) => {
                const img = document.createElement('img');
                img.src = src;
                img.alt = alt;
                img.loading = 'lazy';
                return img;
            }));
            position.textContent = `${groupIndex + 1} / ${groups.length}`;
            homeTeam.style.opacity = '1';
        }, prefersReducedMotion ? 0 : 160);
    };
    document.querySelector('[data-team-prev]').addEventListener('click', () => showGroup(groupIndex - 1));
    document.querySelector('[data-team-next]').addEventListener('click', () => showGroup(groupIndex + 1));
}

const serviceSelect = document.getElementById('service');
if (serviceSelect) {
    const requestedService = new URLSearchParams(window.location.search).get('service');
    if (requestedService && Array.from(serviceSelect.options).some((option) => option.value === requestedService)) {
        serviceSelect.value = requestedService;
    }
}


const publicApiBase = window.CC_API_BASE || '';
const htmlEscape = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const textBody = (value='') => htmlEscape(value).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/\n/g,'<br>');
const resolvePublicImage = (value='') => { try { return new URL(value, `${publicApiBase}/`).href; } catch { return ''; } };
async function getPublic(path) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
        const response = await fetch(`${publicApiBase}/api/public/${path}`, { signal: controller.signal });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Content could not be loaded.');
        return data;
    } catch (error) {
        if (error.name === 'AbortError') throw new Error('The content server took too long to respond. Please try again.');
        if (error instanceof TypeError) throw new Error('Could not connect to the content server. Check the API URL and CORS settings.');
        throw error;
    } finally { window.clearTimeout(timeout); }
}

// Published projects replace the static starter examples when the CMS has content.
getPublic('projects').then((projects) => {
    if (!projects.length) return;
    const homeTrack = document.querySelector('#home-projects-track');
    if (homeTrack) homeTrack.innerHTML = projects.slice(0,6).map((project) => `<a class="home-project card" href="projects.html?project=${encodeURIComponent(project.slug)}">${project.coverImage?`<img src="${htmlEscape(resolvePublicImage(project.coverImage))}" alt="${htmlEscape(project.title)}" loading="lazy">`:''}<span class="tag">${htmlEscape(project.category||'Project')}</span><h3>${htmlEscape(project.title)}</h3><p>${htmlEscape(project.summary)}</p></a>`).join('');
    const projectArea = document.querySelector('#projects-list');
    if (projectArea) {
        const selectedSlug = new URLSearchParams(location.search).get('project');
        const selected = selectedSlug && projects.find((project) => project.slug === selectedSlug);
        if (selected) {
            projectArea.hidden = true;
            const detail = document.querySelector('#project-detail');
            if (detail) {
                detail.hidden = false;
                detail.innerHTML = `<a class="content-back" href="projects.html">← All projects</a>${selected.coverImage?`<img src="${htmlEscape(resolvePublicImage(selected.coverImage))}" alt="${htmlEscape(selected.title)}">`:''}<span class="content-meta">${htmlEscape(selected.category||'Project')}</span><h1>${htmlEscape(selected.title)}</h1><p>${htmlEscape(selected.summary)}</p><div class="content-detail-body">${textBody(selected.body||'')}</div>${selected.technologies?.length?`<p><strong>Built with:</strong> ${htmlEscape(selected.technologies.join(', '))}</p>`:''}`;
            }
        } else {
            projectArea.innerHTML = projects.map((project) => `<article class="content-card">${project.coverImage?`<img src="${htmlEscape(resolvePublicImage(project.coverImage))}" alt="${htmlEscape(project.title)}" loading="lazy">`:''}<div class="content-card-copy"><span class="content-meta">${htmlEscape(project.category||'Project')}</span><h2>${htmlEscape(project.title)}</h2><p>${htmlEscape(project.summary)}</p><a class="text-link" href="projects.html?project=${encodeURIComponent(project.slug)}">View project <span aria-hidden="true">→</span></a></div></article>`).join('');
        }
    }
}).catch(() => {});

const blogList=document.querySelector('#blog-list');
if(blogList){
 const slug=new URLSearchParams(location.search).get('post');
 if(slug){blogList.hidden=true;const detail=document.querySelector('#blog-detail');detail.hidden=false;getPublic(`blogs/${encodeURIComponent(slug)}`).then(post=>{document.title=`${post.title} | Code Collective`;detail.innerHTML=`<a class="content-back" href="blog.html">← All articles</a>${post.coverImage?`<img src="${htmlEscape(resolvePublicImage(post.coverImage))}" alt="${htmlEscape(post.title)}">`:''}<span class="content-meta">${htmlEscape(post.author)} · ${new Date(post.publishedAt||post.createdAt).toLocaleDateString()}</span><h1>${htmlEscape(post.title)}</h1><p class="content-body">${textBody(post.body||post.excerpt)}</p>`;}).catch(error=>{detail.innerHTML=`<p>${htmlEscape(error.message)}</p><a href="blog.html">Back to articles</a>`;});}
 else getPublic('blogs').then(posts=>{blogList.innerHTML=posts.length?posts.map(post=>`<article class="content-card">${post.coverImage?`<img src="${htmlEscape(resolvePublicImage(post.coverImage))}" alt="${htmlEscape(post.title)}" loading="lazy">`:''}<div class="content-card-copy"><span class="content-meta">${htmlEscape(post.author)} · ${new Date(post.publishedAt||post.createdAt).toLocaleDateString()}</span><h2>${htmlEscape(post.title)}</h2><p>${htmlEscape(post.excerpt)}</p><a class="text-link" href="blog.html?post=${encodeURIComponent(post.slug)}">Read article <span aria-hidden="true">→</span></a></div></article>`).join(''):'<p>No articles have been published yet.</p>';}).catch(error=>{blogList.innerHTML=`<p>${htmlEscape(error.message)}</p>`;});
}

const careerList=document.querySelector('#career-list');
if(careerList){
 const slug=new URLSearchParams(location.search).get('job');
 if(slug){careerList.hidden=true;const detail=document.querySelector('#career-detail');detail.hidden=false;getPublic(`careers/${encodeURIComponent(slug)}`).then(job=>{document.title=`${job.title} | Careers | Code Collective`;detail.innerHTML=`<a class="content-back" href="careers.html">← All opportunities</a>${job.coverImage?`<img src="${htmlEscape(resolvePublicImage(job.coverImage))}" alt="${htmlEscape(job.title)}">`:''}<span class="content-meta">${htmlEscape(job.location)} · ${htmlEscape(job.employmentType)}</span><h1>${htmlEscape(job.title)}</h1><p>${htmlEscape(job.summary)}</p><h2>About the role</h2><div class="content-detail-body">${textBody(job.description)}</div>${job.requirements?`<div class="content-detail-body">${textBody(job.requirements)}</div>`:''}<form id="career-application-form" class="career-form"><h2>Apply for this role</h2><label>Full name<input name="fullName" autocomplete="name" required maxlength="160"></label><label>Email<input name="email" type="email" autocomplete="email" required maxlength="254"></label><label>Phone<input name="phone" type="tel" autocomplete="tel" maxlength="60"></label><label>Why do you want this role?<textarea name="coverLetter" rows="5" maxlength="10000" required></textarea></label><p class="application-file-hint">Provide either a PDF resume or a portfolio link. One is required.</p><label>Portfolio link<input name="portfolioUrl" type="url" placeholder="https://your-portfolio.example" maxlength="500"></label><label>Resume (PDF, max 8 MB)<input name="resume" type="file" accept="application/pdf,.pdf"></label><button class="btn btn-primary" type="submit">Send application</button><p id="career-application-message" role="status"></p></form>`;document.querySelector('#career-application-form').addEventListener('submit',async(event)=>{event.preventDefault();const form=event.currentTarget;const status=document.querySelector('#career-application-message');const hasResume=Boolean(form.elements.resume.files.length);const hasPortfolio=Boolean(form.elements.portfolioUrl.value.trim());if(!hasResume&&!hasPortfolio){status.textContent='Add either a PDF resume or a portfolio link.';return;}status.textContent='Sending…';try{const response=await fetch(`${publicApiBase}/api/public/careers/${encodeURIComponent(job.slug)}/applications`,{method:'POST',body:new FormData(form)});const result=await response.json();if(!response.ok)throw new Error(result.error||'Application could not be sent.');status.textContent=result.message;form.reset();}catch(error){status.textContent=error.message;}});}).catch(error=>{detail.innerHTML=`<p>${htmlEscape(error.message)}</p><a href="careers.html">Back to opportunities</a>`;});}
 else getPublic('careers').then(jobs=>{careerList.innerHTML=jobs.length?jobs.map(job=>`<article class="career-card">${job.coverImage?`<img class="career-cover" src="${htmlEscape(resolvePublicImage(job.coverImage))}" alt="${htmlEscape(job.title)}" loading="lazy">`:''}<span class="content-meta">${htmlEscape(job.location)} · ${htmlEscape(job.employmentType)}${job.deadline?` · Apply by ${new Date(job.deadline).toLocaleDateString()}`:''}</span><h2>${htmlEscape(job.title)}</h2><p>${htmlEscape(job.summary)}</p><a class="btn btn-primary" href="careers.html?job=${encodeURIComponent(job.slug)}">View role &amp; apply</a></article>`).join(''):'<p>There are no open roles right now. Check back soon.</p>';}).catch(error=>{careerList.innerHTML=`<p>${htmlEscape(error.message)}</p>`;});
}
