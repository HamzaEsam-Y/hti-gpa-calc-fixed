// Keep every GPA entry within the 0–4 scale, including dynamically created fields.
(() => {
  const isGpaInput = (input) => input instanceof HTMLInputElement &&
    (input.matches("[data-gpa-limit]") || input.id === "prevGpaPageInput");

  const clampGpaInput = (input) => {
    if (!isGpaInput(input)) return;
    input.min = "0";
    input.max = "4";
    const value = Number.parseFloat(input.value);
    if (Number.isFinite(value) && value > 4) input.value = "4";
  };

  const removeQuickCalcButton = () => {
    document.querySelectorAll("button[onclick]")
      .forEach((button) => {
        if (button.getAttribute("onclick") === "skipProfileSetup()") button.remove();
      });
  };

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("button[onclick]");
    if (button?.getAttribute("onclick") === "skipProfileSetup()") {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  document.addEventListener("input", (event) => clampGpaInput(event.target), true);
  document.addEventListener("change", (event) => clampGpaInput(event.target), true);

  const clampExisting = () => document.querySelectorAll("input[data-gpa-limit], #prevGpaPageInput")
    .forEach(clampGpaInput);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", clampExisting, { once: true });
  } else {
    clampExisting();
  }

  const observeDom = () => {
    clampExisting();
    removeQuickCalcButton();
    new MutationObserver((records) => {
      records.forEach((record) => record.addedNodes.forEach((node) => {
        if (node instanceof Element) {
          if (isGpaInput(node)) clampGpaInput(node);
          node.querySelectorAll?.("input[data-gpa-limit], #prevGpaPageInput").forEach(clampGpaInput);
          if (node.matches?.("button[onclick]") && node.getAttribute("onclick") === "skipProfileSetup()") node.remove();
          node.querySelectorAll?.("button[onclick]").forEach((button) => {
            if (button.getAttribute("onclick") === "skipProfileSetup()") button.remove();
          });
        }
      }));
    }).observe(document.documentElement, { childList: true, subtree: true });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", observeDom, { once: true });
  } else {
    observeDom();
  }
})();

// When the student picks a different year (2, 3 or 4) in the profile form, always show the
// completed-courses page. A stale saved "already confirmed" flag used to skip it silently.
window.addEventListener("load", () => {
  const original = window.saveProfileData;
  if (typeof original !== "function" || original.__pastCoursesWrapped) return;
  const KEY = "hti_past_confirmed_batches";
  const text = (id) => (document.getElementById(id)?.textContent || "").trim();
  const wrapped = function () {
    const before = text("displayStudentBatch");
    const wanted = (document.getElementById("modalStudentBatch")?.value || "").trim();
    const firstYear = (typeof ALL_BATCHES !== "undefined" && ALL_BATCHES[0]) || "";
    let saved = null;
    let cleared = false;
    if (wanted && wanted !== before && wanted !== firstYear) {
      try { saved = localStorage.getItem(KEY); localStorage.removeItem(KEY); cleared = true; } catch (e) {}
    }
    const result = original.apply(this, arguments);
    if (cleared && text("displayStudentBatch") !== wanted && saved !== null) {
      try { localStorage.setItem(KEY, saved); } catch (e) {}
    }
    return result;
  };
  wrapped.__pastCoursesWrapped = true;
  window.saveProfileData = wrapped;
});
