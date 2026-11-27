async function detectBrowser() {
	const userAgent = navigator.userAgent;

	if (userAgent.includes("OPR")) {
		return BrowserType.Opera;
	}

	if (userAgent.includes("Firefox")) {
		return BrowserType.Firefox;
	}

	if (userAgent.includes("Edg")) {
		return BrowserType.Edge;
	}

	const isBrave = navigator.brave && (await navigator.brave.isBrave());

	if (isBrave) {
		return BrowserType.Brave;
	}

	if (userAgent.includes("Chrome")) {
		return BrowserType.Chrome;
	}

	return BrowserType.Unknown;
}

async function getBrowserType() {
	const { cfg: config } = await chrome.storage.local.get("cfg");

	if (config?.browserType !== undefined && config?.browserType !== BrowserType.Unknown) {
		return config.browserType;
	}

	const detectedBrowser = await detectBrowser();

	return detectedBrowser;
}

async function checkRequiredPermissions() {
	const allRequiredPermissions = await getAllRequiredPermissions();
	const permissionsCheck = await chrome.runtime.sendMessage({
		msg: "check-permissions",
		permissions: {
			data_collection: allRequiredPermissions.data_collection,
		},
	});

	return permissionsCheck?.isGranted;
}

checkRequiredPermissions().then((hasRequiredPermissions) => {
	if (hasRequiredPermissions) {
		return;
	}

	document.body.appendChild(
		new DataCollectionConsentDialog({
			onDecline: () => {
				chrome.tabs.update({
					url: "/action/pages/getMore/index.html",
				});

				chrome.runtime.sendMessage({
					msg: "get_more_page_open",
				});
			},
		}).node,
	);
});

document.body.appendChild(
	new Header({
		title: chrome.i18n.getMessage("welcome_page_header_text"),
		subtitle: chrome.i18n.getMessage("welcome_page_subheader"),
	}).node,
);

document.body.appendChild(new MainContent().node);

document.body.appendChild(new Footer().node);

getBrowserType().then((browser) => {
	document.body.appendChild(new InfoTile({ browser }).node);
});
