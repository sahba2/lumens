"use strict";

const exifSwitch = document.getElementById("exif-switch");
const notifSwitch = document.getElementById("notif-switch");
const exifSlider = document.getElementById("exif-slider");
const notifSlider = document.getElementById("notif-slider");
const notifSection = document.getElementById("exif-notif-section");
const restartTooltip = document.getElementById("metadata-tooltip");

const isChrome = /chrome/i.test(navigator.userAgent);
let hasPermissions = false;

(async () => {
	const [{ cfg: config }, permissionsCheck] = await Promise.all([
		chrome.storage.local.get("cfg"),
		chrome.runtime.sendMessage({
			msg: "check-permissions",
			permissions: FeaturePermissions.websiteScan,
		}),
	]);

	hasPermissions = permissionsCheck?.isGranted || false;

	exifSwitch.checked = config.exifClean;
	notifSwitch.checked = config.notifications && hasPermissions;

	updateNotifSectionStyle();

	exifSlider.style.display = "block";
	notifSlider.style.display = "block";
	restartTooltip.style.display = config.protectionStatus === ProtectionStatus.RestartRequired ? "flex" : "none";
})();

chrome.storage.onChanged.addListener(function (changes, namespace) {
	const cfg = changes.cfg?.newValue;

	if (cfg && namespace === "local") {
		if (cfg.exifClean !== undefined) {
			exifSwitch.checked = Boolean(cfg.exifClean);
			updateNotifSectionStyle();
		}
		if (cfg.protectionStatus) {
			restartTooltip.style.display = cfg.protectionStatus === ProtectionStatus.RestartRequired ? "flex" : "none";
		}
	}
});

function updateNotifSectionStyle() {
	if (!exifSwitch.checked) {
		notifSection.style.opacity = "0.5";
		notifSection.style.pointerEvents = "none";

		return;
	}

	notifSection.style.opacity = "1";
	notifSection.style.pointerEvents = "auto";
}

exifSwitch.addEventListener("change", async (event) => {
	updateNotifSectionStyle();

	const { cfg: config } = await chrome.storage.local.get("cfg");
	config.exifClean = event.target.checked;

	await chrome.storage.local.set({ cfg: config });

	chrome.runtime.sendMessage({ msg: "exif", setting: event.target.checked });
});

notifSwitch.addEventListener("change", async (event) => {
	if (event.target.checked && !hasPermissions) {
		chrome.permissions.request(getRequestablePermissions(FeaturePermissions.websiteScan, isChrome));
	}

	const { cfg: config } = await chrome.storage.local.get("cfg");
	config.notifications = event.target.checked;

	chrome.storage.local.set({ cfg: config });

	if (event.target.checked && !isChrome && !hasPermissions) {
		setTimeout(() => window.close(), 500);
	}
});
