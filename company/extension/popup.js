// The popup is what everyone using the browser sees, so it shows a notice of
// monitoring and no log data. The dashboard behind the button asks for the
// admin passcode.
document.getElementById("open").onclick = () => chrome.runtime.openOptionsPage();

// On a managed computer, name the organization, and drop the dashboard button
// when IT has switched the dashboard off.
chrome.runtime.sendMessage({ type: "ADMIN_STATUS" }, (st) => {
  if (!st || !st.managed) return;
  if (st.organization) document.getElementById("who").textContent = `${st.organization} monitors the use of AI tools in this browser.`;
  if (st.dashboard === "disabled") document.getElementById("open").hidden = true;
});
