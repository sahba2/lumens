"use strict";

const scanSwitch = document.getElementById("scan-switch");
const slider = document.getElementById("scan-slider");

const isChrome = /chrome/i.test(navigator.userAgent);

let hasPermissions = false;
let missingPermissions = {};

(async () => {
	const [{ cfg: config }, permissionsCheck] = await Promise.all([
		chrome.storage.local.get("cfg"),
		chrome.runtime.sendMessage({
			msg: "check-permissions",
			permissions: FeaturePermissions.websiteScan,
		}),
	]);

	hasPermissions = permissionsCheck?.isGranted || false;
	missingPermissions = permissionsCheck?.missing || {};

	scanSwitch.checked = config.isWebsiteScanEnabled && hasPermissions;
	slider.style.display = "block";
})();

scanSwitch.addEventListener("change", async (event) => {
	if (event.target.checked && !hasPermissions) {
		if (missingPermissions.data_collection) {
			chrome.tabs.create({ url: "/action/pages/dataCollectionConsent/index.html" });
			chrome.runtime.sendMessage({
				msg: "data_collection_page_open",
			});
			window.close();

			return;
		}

		chrome.permissions.request(getRequestablePermissions(FeaturePermissions.websiteScan, isChrome));
	}

	const { cfg: config } = await chrome.storage.local.get("cfg");

	chrome.storage.local.set({ cfg: { ...config, isWebsiteScanEnabled: event.target.checked } });

	if (event.target.checked && !isChrome && !hasPermissions) {
		setTimeout(() => window.close(), 500);
	}
});
