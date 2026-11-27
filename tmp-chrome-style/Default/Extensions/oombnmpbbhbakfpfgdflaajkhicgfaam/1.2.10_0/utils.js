const HelpLinkTopic = {
	main: "idh_config_bps",
	privacyPolicy: "privacy_policy",
	blockedContent: "idh_config_bps_blocked_content",
	eula: "eula",
};

function GetLangCode() {
	const localeCode = chrome.i18n.getUILanguage();

	return LangMap.get(localeCode) || DefaultLang;
}

function GetHelpLink(productType, productVersion, topic = HelpLinkTopic.main) {
	let productCode = ProductCode.SecurityUltimate;

	for (const [key, value] of ProductMap) {
		if (value.name === productType) {
			productCode = key;

			break;
		}
	}

	const helpURL = `https://help.eset.com/getHelp?product=${productCode}&version=${
		productVersion || "latest"
	}&lang=${GetLangCode()}&topic=${topic}`;

	return helpURL;
}

function getDomElementsFromString(htmlString) {
	const parser = new DOMParser();
	const doc = parser.parseFromString(htmlString, "text/html");

	return Array.from(doc.body.childNodes);
}

async function openSettingsPage() {
	const settingsPageUrl = chrome.runtime.getURL("action/settings.html");
	const [targetTab] = await chrome.tabs.query({ url: settingsPageUrl, currentWindow: true });

	if (targetTab) {
		await chrome.tabs.update(targetTab.id, { active: true });
	} else {
		await chrome.tabs.create({ url: settingsPageUrl });
	}

	window.close();
}

function getRequestablePermissions(featurePermissions, isChrome = /chrome/i.test(navigator.userAgent)) {
	if (!isChrome) {
		return featurePermissions;
	}

	const { data_collection, ...requestablePermissions } = featurePermissions;

	return requestablePermissions;
}

async function getAvailableFeatures() {
	const availableFeatures = [Feature.secureSearch, Feature.browserCleanupCookieSettings];

	const { cfg: config } = await chrome.storage.local.get("cfg");

	if (config.isWebsiteScanSupported) {
		availableFeatures.push(Feature.websiteScan);
	}

	if (
		config.productType === ProductMap.get(ProductCode.InternetSecurity).name ||
		config.productType === ProductMap.get(ProductCode.SecurityGamingEdition).name
	) {
		return availableFeatures;
	}

	if (config.isLlmScanSupported) {
		availableFeatures.push(Feature.llmScan);
	}

	if (config.productType === ProductMap.get(ProductCode.SmartSecurityPremium).name) {
		return availableFeatures;
	}

	availableFeatures.push(Feature.exifCleaner);

	return availableFeatures;
}

function concatPermissions(permissions = []) {
	const combinedPermissions = {
		origins: [],
		permissions: [],
		data_collection: [],
	};

	for (const permission of permissions) {
		if (permission.origins) {
			combinedPermissions.origins.push(...permission.origins);
		}

		if (permission.permissions) {
			combinedPermissions.permissions.push(...permission.permissions);
		}

		if (permission.data_collection) {
			combinedPermissions.data_collection.push(...permission.data_collection);
		}
	}

	return combinedPermissions;
}

async function getAllRequiredPermissions() {
	const features = await getAvailableFeatures();
	const requiredPermissions = features.map((feature) => FeaturePermissions[feature]);

	return concatPermissions(requiredPermissions);
}
