// Names the approved tools from the live settings, so the block page never
// contradicts what an administrator has actually configured.
// GET_APPROVED needs no sign-in, and answers with the approved list only.
chrome.runtime.sendMessage({ type: "GET_APPROVED" }, (res) => {
  const list = ((res && res.allowed) || []).slice().sort();
  const el = document.getElementById("approved");
  if (!list.length) { el.textContent = "No AI tools are currently approved."; return; }
  el.textContent = "Approved AI tools: ";
  // Built with DOM nodes rather than innerHTML: the entries are user-entered.
  list.forEach((d, i) => {
    if (i) el.append(", ");
    const a = document.createElement("a");
    a.href = "https://" + d;
    a.textContent = d;
    el.append(a);
  });
});
