// Names the approved tools from the live settings, so the block page never
// contradicts what an administrator has actually configured.
chrome.runtime.sendMessage({ type: "GET_LISTS" }, (res) => {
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
