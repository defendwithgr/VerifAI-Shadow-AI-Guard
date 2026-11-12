// The popup is what everyone using the browser sees, so it shows a notice of
// monitoring and no log data. The dashboard behind the button asks for the
// admin passcode.
document.getElementById("open").onclick = () => chrome.runtime.openOptionsPage();
