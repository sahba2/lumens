"use strict";

const searchSwitch = document.getElementById("search-switch");
const searchSlider = document.getElementById("search-slider");

const isChrome = /chrome/i.test(navigator.userAgent);

let hasPermissions = false;

(async () => {
	const [{ cfg: config }, permissionsCheck] = await Promise.all([
		chrome.storage.local.get("cfg"),
		chrome.runtime.sendMessage({
			msg: "check-permissions",
			permissions: FeaturePermissions.secureSearch,
		}),
	]);

	hasPermissions = permissionsCheck?.isGranted || false;

	searchSwitch.checked = config.searchOption && hasPermissions;
	searchSlider.style.display = "block";
})();

searchSwitch.addEventListener("change", async (event) => {
	if (event.target.checked && !hasPermissions) {
		chrome.permissions.request(FeaturePermissions.secureSearch);
	}

	const { cfg: config } = await chrome.storage.local.get("cfg");

	chrome.storage.local.set({ cfg: { ...config, searchOption: event.target.checked } });

	if (event.target.checked && !isChrome && !hasPermissions) {
		setTimeout(() => window.close(), 500);
	}
});
