const form = document.querySelector("#reviewForm");
const copyInput = document.querySelector("#marketingCopy");
const reviewButton = document.querySelector("#reviewButton");
const errorBox = document.querySelector("#formError");
const resultsSection = document.querySelector("#resultsSection");
const methodStages = [...document.querySelectorAll(".method-list li")];
const progressRegion = document.querySelector("#reviewProgress");
const progressTrack = document.querySelector("#progressTrack");
const progressFill = document.querySelector("#progressFill");
const progressLabel = document.querySelector("#progressLabel");
const progressValue = document.querySelector("#progressValue");
let progressTimers = [];

const sampleCopy = `Meet BrightLift, the revolutionary daily supplement guaranteed to erase fatigue and improve focus by 300% in just seven days.

Clinically proven. Doctor approved. Zero side effects.

Order in the next 10 minutes to lock in your exclusive 50% discount forever. Results are guaranteed or your money back.`;

document.querySelector("#sampleButton").addEventListener("click", () => {
  copyInput.value = sampleCopy;
  updateCharacterCount();
  copyInput.focus();
});

copyInput.addEventListener("input", updateCharacterCount);

function updateCharacterCount() {
  document.querySelector("#characterCount").textContent =
    `${copyInput.value.length.toLocaleString()} / 30,000`;
}

async function checkHealth() {
  try {
    const health = await fetch("/api/health").then((result) => result.json());
    const dot = document.querySelector("#statusDot");
    const label = document.querySelector("#systemStatus");
    dot.className = `status-dot ${health.configured ? "ready" : "warning"}`;
    label.textContent = health.configured ? `${health.model} ready` : "API key needed";
  } catch {
    document.querySelector("#systemStatus").textContent = "Server offline";
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorBox.textContent = "";

  if (copyInput.value.trim().length < 10) return showError("Add marketing copy to review.");

  setLoading(true);
  startProgress();

  try {
    const body = { copy: copyInput.value };
    const request = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await request.json();
    if (!request.ok) throw new Error(payload.error || "Review failed.");
    completeProgress();
    renderResults(payload);
  } catch (error) {
    resetProgress();
    showError(error.message);
  } finally {
    setLoading(false);
    methodStages.forEach((stage) => stage.classList.remove("active"));
  }
});

function setLoading(isLoading) {
  reviewButton.disabled = isLoading;
  reviewButton.querySelector("span").textContent =
    isLoading ? "Reviewing rules and claims..." : "Run compliance review";
}

function animateStages() {
  const progressSteps = [
    { value: 18, label: "Mapping relevant rules" },
    { value: 40, label: "Inspecting claims" },
    { value: 63, label: "Building findings" },
    { value: 84, label: "Drafting compliant copy" },
  ];

  methodStages.forEach((stage, index) => {
    stage.classList.remove("active", "done");
    const timer = window.setTimeout(() => {
      methodStages.forEach((item, itemIndex) => {
        item.classList.toggle("active", itemIndex === index);
        item.classList.toggle("done", itemIndex < index);
      });
      updateProgress(progressSteps[index].value, progressSteps[index].label);
    }, index * 1100);
    progressTimers.push(timer);
  });
}

function startProgress() {
  clearProgressTimers();
  progressRegion.hidden = false;
  progressRegion.classList.remove("complete");
  updateProgress(6, "Preparing review");
  animateStages();
}

function updateProgress(value, label) {
  progressFill.style.width = `${value}%`;
  progressTrack.setAttribute("aria-valuenow", String(value));
  progressLabel.textContent = label;
  progressValue.textContent = `${value}%`;
}

function completeProgress() {
  clearProgressTimers();
  methodStages.forEach((stage) => stage.classList.add("done"));
  progressRegion.classList.add("complete");
  updateProgress(100, "Review complete");

  progressTimers.push(window.setTimeout(resetProgress, 900));
}

function resetProgress() {
  clearProgressTimers();
  progressRegion.hidden = true;
  progressRegion.classList.remove("complete");
  updateProgress(0, "Preparing review");
}

function clearProgressTimers() {
  progressTimers.forEach((timer) => window.clearTimeout(timer));
  progressTimers = [];
}

function showError(message) {
  errorBox.textContent = message;
}

function renderResults(data) {
  const verdictLabels = {
    blocked: "Blocked",
    needs_review: "Needs review",
    compliant: "Compliant",
  };

  document.querySelector("#scoreValue").textContent = data.compliance_score;
  document.querySelector("#scoreRing").style.background =
    `radial-gradient(circle closest-side, #f4f2eb 78%, transparent 80% 99%), ` +
    `conic-gradient(var(--green) ${data.compliance_score}%, #d9d8d0 0)`;
  document.querySelector("#verdictBadge").textContent = verdictLabels[data.verdict];
  document.querySelector("#resultSummary").textContent = data.executive_summary;
  document.querySelector("#reviewerNote").textContent = data.reviewer_note;
  document.querySelector("#ruleCount").textContent = data.rules_considered.length;
  document.querySelector("#findingCount").textContent =
    `${data.findings.length} ${data.findings.length === 1 ? "item" : "items"}`;
  document.querySelector("#compliantRewrite").textContent = data.compliant_rewrite;

  document.querySelector("#findingsList").replaceChildren(
    ...data.findings.map((finding) => {
      const card = document.createElement("article");
      card.className = "finding-card";
      card.innerHTML = `
        <div class="finding-top">
          <div class="finding-title">
            <span class="severity ${escapeHtml(finding.severity)}"></span>
            <h4>${escapeHtml(finding.title)}</h4>
          </div>
          <span class="finding-category">${escapeHtml(finding.category)}</span>
        </div>
        <div class="rule-reference">${escapeHtml(finding.rule_reference)}</div>
        <div class="evidence">“${escapeHtml(finding.evidence)}”</div>
        <p>${escapeHtml(finding.explanation)}</p>
        <div class="fix-box">
          <strong>Recommended change</strong>
          ${escapeHtml(finding.suggested_fix)}
        </div>
      `;
      return card;
    }),
  );

  document.querySelector("#examplesList").replaceChildren(
    ...data.compliant_examples.map((example) => {
      const card = document.createElement("article");
      card.className = "example-card";
      card.innerHTML = `<strong>${escapeHtml(example.label)}</strong><p>${escapeHtml(example.copy)}</p>`;
      return card;
    }),
  );

  resultsSection.hidden = false;
  resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

document.querySelector("#copyRewriteButton").addEventListener("click", async (event) => {
  const text = document.querySelector("#compliantRewrite").textContent;
  await navigator.clipboard.writeText(text);
  event.currentTarget.textContent = "Copied";
  window.setTimeout(() => {
    event.currentTarget.textContent = "Copy final rewrite";
  }, 1600);
});

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

checkHealth();
