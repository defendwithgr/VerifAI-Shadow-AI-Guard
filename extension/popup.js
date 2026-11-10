chrome.runtime.sendMessage({ type: "GET_LOGS" }, ({ ai, pii }) => {
  document.getElementById("a").textContent = ai.length;
  document.getElementById("b").textContent = ai.filter((r) => r.action === "BLOCKED").length;
  document.getElementById("p").textContent = pii.length;
});
document.getElementById("open").onclick = () => chrome.runtime.openOptionsPage();
