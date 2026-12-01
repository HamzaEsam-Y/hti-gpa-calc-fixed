// Backup restore: validate the file before applying, keep current data on error,
// and push undo steps so a restore can be reverted. Replaces handleRestoreBackup (ui.js).
(() => {
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const isStr = (v) => typeof v === "string";
  const isNumStr = (v) => typeof v === "string" || (typeof v === "number" && isFinite(v));
  const isBool = (v) => typeof v === "boolean";

  // returns "" when valid, otherwise a short reason
  function checkBackup(d) {
    if (!isObj(d)) return "not-object";
    if (!isObj(d.allYearsCourses)) return "allYearsCourses";
    for (const b of ALL_BATCHES) {
      const y = d.allYearsCourses[b];
      if (!isObj(y)) return "batch:" + b;
      for (const t of ["term_1", "term_2", "summer_term"]) {
        if (y[t] === undefined && t === "summer_term") continue;
        if (!Array.isArray(y[t])) return "term:" + b + ":" + t;
        for (const c of y[t]) {
          if (!isObj(c)) return "course";
          if (c.searchVal !== undefined && !isStr(c.searchVal)) return "course.searchVal";
          if (c.grade !== undefined && c.grade !== null && !isStr(c.grade)) return "course.grade";
          if (c.credits !== undefined && c.credits !== null && !isNumStr(c.credits)) return "course.credits";
        }
      }
    }
    for (const k of ["name", "code", "year"]) if (d[k] !== undefined && !isStr(d[k])) return k;
    if (d.batch !== undefined && !ALL_BATCHES.includes(d.batch)) return "batch";
    if (d.currentViewYear !== undefined && !ALL_BATCHES.includes(d.currentViewYear)) return "currentViewYear";
    for (const k of ["prevHours", "prevGpa"]) if (d[k] !== undefined && !isNumStr(d[k])) return k;
    for (const k of ["prevAttemptedHours", "prevAttemptedFor", "priorWarningsCount"]) {
      if (d[k] !== undefined && !isNumStr(d[k])) return k;
    }
    for (const k of ["hasConfiguredPastCourses", "priorWarnAnswered", "hasPriorWarnings"]) {
      if (d[k] !== undefined && !isBool(d[k])) return k;
    }
    if (d.pastConfirmedBatches !== undefined && !Array.isArray(d.pastConfirmedBatches)) return "pastConfirmedBatches";
    if (d.summerTraining !== undefined && !isObj(d.summerTraining)) return "summerTraining";
    return "";
  }

  // Same cleaning as safe-names.js: no tags, no double quotes in any restored string
  const cleanStr = (s) => s.replace(/</g, "\u2039").replace(/>/g, "\u203A").replace(/"/g, "\u201D");
  const cleanDeep = (v) => {
    if (typeof v === "string") return cleanStr(v);
    if (Array.isArray(v)) return v.map(cleanDeep);
    if (isObj(v)) {
      const o = {};
      Object.keys(v).forEach((k) => { if (k !== "__proto__") o[cleanStr(k)] = cleanDeep(v[k]); });
      return o;
    }
    return v;
  };

  // addCourseRow (ui.js) puts searchVal into innerHTML: escape it so it is always inert text
  const escHtml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const installRowGuard = () => {
    if (window.__rowGuardInstalled || typeof window.addCourseRow !== "function") return;
    window.__rowGuardInstalled = true;
    const orig = window.addCourseRow;
    const guarded = function (semId, courseData, triggerSave) {
      let cd = courseData;
      if (cd && typeof cd === "object") {
        cd = Object.assign({}, cd);
        if (cd.searchVal !== undefined && cd.searchVal !== null) cd.searchVal = escHtml(cd.searchVal);
        if (typeof cd.grade !== "string" && cd.grade !== undefined) cd.grade = "A";
      }
      const args = Array.prototype.slice.call(arguments);
      args[1] = cd;
      return orig.apply(this, args);
    };
    Object.keys(orig).forEach((k) => { guarded[k] = orig[k]; });
    window.addCourseRow = guarded;
  };

  const validatedRestore = function (event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    const bad = () => showToast("ملف النسخة الاحتياطية غير صالح أو تالف! لم يتم تغيير أي بيانات.", true);
    const reader = new FileReader();
    reader.onerror = bad;
    reader.onload = function (e) {
      let data;
      try {
        data = JSON.parse(e.target.result);
      } catch (err) {
        return bad();
      }
      if (checkBackup(data)) return bad();
      data = cleanDeep(data);
      const hm = window.historyManager || (typeof historyManager !== "undefined" ? historyManager : null);
      try {
        let pre = null;
        if (hm) {
          pre = hm._capture("قبل استعادة النسخة الاحتياطية");
          pre._full = true;
        }
        // fill an omitted summer term so the app never meets an undefined list
        for (const b of ALL_BATCHES) {
          if (!Array.isArray(data.allYearsCourses[b].summer_term)) data.allYearsCourses[b].summer_term = [];
        }
        applyLoadedData(data);
        autoSaveAll();
        if (hm && pre) {
          const push = (s) => {
            hm.undoStack.push(s);
            if (hm.undoStack.length > hm.maxHistory) hm.undoStack.shift();
          };
          const top = hm.undoStack[hm.undoStack.length - 1];
          const same = top && top._full && top._key === pre._key &&
            JSON.stringify(top.extra) === JSON.stringify(pre.extra);
          if (!same) push(pre);
          const post = hm._capture("استعادة نسخة احتياطية");
          post._full = true;
          push(post);
          hm.redoStack = [];
          hm.updateUndoUI();
        }
        showToast("تم استعادة بياناتك بنجاح من النسخة الاحتياطية! 🎉");
      } catch (err) {
        console.error(err);
        showToast("تعذّرت الاستعادة، الملف غير متوافق مع التطبيق.", true);
      }
    };
    reader.readAsText(file);
  };
  // ui.js declares its own handleRestoreBackup and may run after this file, so (re)install ours
  // at several moments; the input's onchange calls the global by name at click time.
  const install = () => { window.handleRestoreBackup = validatedRestore; installRowGuard(); };
  install();
  document.addEventListener("DOMContentLoaded", install);
  window.addEventListener("load", install);
  setTimeout(install, 0);
  setTimeout(install, 1500);
})();
