// One-time import of a student's saved data from the old Firebase project into this site's own project.
// Old project is read only here: nothing is ever written to or deleted from it.
(function () {
  if (typeof loadUserDataFromFirestore !== "function") return;
  const original = loadUserDataFromFirestore;
  let oldApp = null;

  function banner(onClick) {
    if (document.getElementById("migrateOldBanner")) return;
    const d = document.createElement("div");
    d.id = "migrateOldBanner";
    d.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:2147483000;background:#065f46;color:#fff;padding:10px 14px;text-align:center;font:600 14px Cairo,Tajawal,sans-serif;direction:rtl";
    d.innerHTML = '<span>كنت مسجل قبل كده؟ انقل بياناتك القديمة مرة واحدة </span><button id="migrateOldBtn" style="margin:0 8px;padding:4px 14px;border-radius:999px;background:#fff;color:#065f46;font-weight:700;border:0;cursor:pointer">نقل بياناتي</button><button id="migrateOldClose" style="background:none;border:0;color:#fff;cursor:pointer;font-size:16px">✕</button>';
    document.body.appendChild(d);
    document.getElementById("migrateOldBtn").onclick = onClick;
    document.getElementById("migrateOldClose").onclick = () => d.remove();
  }

  async function runImport(uid) {
    const btn = document.getElementById("migrateOldBtn");
    try {
      if (btn) btn.disabled = true;
      if (!oldApp) oldApp = firebase.initializeApp(oldFirebaseConfig, "old");
      const oldAuth = oldApp.auth();
      const res = await oldAuth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
      const oldUser = res.user;
      if (!currentUser || (oldUser.email || "").toLowerCase() !== (currentUser.email || "").toLowerCase()) {
        await oldAuth.signOut();
        showToast("لازم تختار نفس حساب جوجل اللي دخلت بيه الموقع.", true);
        if (btn) btn.disabled = false;
        return;
      }
      const snap = await oldApp.firestore().collection("students").doc(oldUser.uid).get();
      await oldAuth.signOut();
      if (!snap.exists) {
        showToast("مفيش بيانات قديمة على الحساب ده.", true);
        const b = document.getElementById("migrateOldBanner"); if (b) b.remove();
        return;
      }
      const cur = await db.collection("students").doc(uid).get();
      if (cur.exists) { showToast("عندك بيانات محفوظة بالفعل، مش هنكتب فوقها.", true); const b = document.getElementById("migrateOldBanner"); if (b) b.remove(); return; }
      await db.collection("students").doc(uid).set(snap.data());
      showToast("تم نقل بياناتك ✓");
      setTimeout(() => location.reload(), 800);
    } catch (e) {
      showToast("تعذر النقل: " + (e && e.message ? e.message : e), true);
      if (btn) btn.disabled = false;
    }
  }

  loadUserDataFromFirestore = async function (uid) {
    try {
      if (isFirebaseReady && db && typeof oldFirebaseConfig !== "undefined") {
        const doc = await db.collection("students").doc(uid).get();
        if (!doc.exists) banner(() => runImport(uid));
      }
    } catch (e) {}
    return original(uid);
  };
})();
