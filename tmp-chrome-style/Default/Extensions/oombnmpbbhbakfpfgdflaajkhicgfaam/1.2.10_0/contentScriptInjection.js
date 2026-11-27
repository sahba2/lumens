const injectionStatus = {
	skip: 0,
	secureSearchGoogle: 1,
	secureSearchBing: 2,
	websiteScan: 3,
	llmScanChatgpt: 4,
	llmScanCopilot: 5,
};
const loadingStatus = {
	loading: "loading",
	complete: "complete",
};
const searchEngine = {
	bing: "bing",
	google: "google",
};
const supportedGoogleSearchParams = {
	tbm: ["vid"],
	udm: ["6", "7", "9", "10", "11", "14", "18", "31", "34", "web"],
};

const tabsState = new Map();

function isUrlMatchSearchEnginePattern(url, engine) {
	const regex = new RegExp(`^https:\\/\\/www\\.${engine}(?:\\.{1}[a-zA-X]+){1,2}\\/search\\?.*`);

	return regex.test(url);
}

async function isSecureSearchScriptInjected(tabId) {
	try {
		await chrome.tabs.sendMessage(tabId, "isInjected", { frameId: 0 });
		return true;
	} catch {
		return false;
	}
}

function isGoogleSeachTabSupported(url) {
	const urlSearchParams = new URLSearchParams(new URL(url).search);
	const tbmParam = urlSearchParams.get("tbm");
	const udmParam = urlSearchParams.get("udm");

	if (
		(!tbmParam && !udmParam) ||
		supportedGoogleSearchParams.tbm.includes(tbmParam) ||
		supportedGoogleSearchParams.udm.includes(udmParam)
	) {
		return true;
	}

	return false;
}

async function getInjectionStatus(tabId, url) {
	if (!["http://", "https://", "file:///"].some((protocol) => url.startsWith(protocol))) {
		return injectionStatus.skip;
	}

	if (isUrlMatchSearchEnginePattern(url, searchEngine.google)) {
		if ((await isSecureSearchScriptInjected(tabId)) || !isGoogleSeachTabSupported(url)) {
			return injectionStatus.skip;
		}

		return injectionStatus.secureSearchGoogle;
	}

	if (isUrlMatchSearchEnginePattern(url, searchEngine.bing)) {
		if (await isSecureSearchScriptInjected(tabId)) {
			return injectionStatus.skip;
		}

		return injectionStatus.secureSearchBing;
	}

	const { cfg: config } = await chrome.storage.local.get("cfg");
	const { isGranted: hasLlmScanDataCollectionPermissions } = await checkPermissions({
		data_collection: FeaturePermissions.llmScan.data_collection,
	});

	if (config.isLlmScanSupported && config.isLlmScanEnabled && hasLlmScanDataCollectionPermissions) {
		const parsedUrl = new URL(url);

		if (parsedUrl.origin === "https://chatgpt.com") {
			return injectionStatus.llmScanChatgpt;
		}

		if (
			["https://m365.cloud.microsoft", "https://copilot.cloud.microsoft", "https://copilot.com"].includes(
				parsedUrl.origin,
			) &&
			parsedUrl.pathname.startsWith("/chat")
		) {
			return injectionStatus.llmScanCopilot;
		}
	}

	const { isGranted: hasWebsiteScanDataCollectionPermissions } = await checkPermissions({
		data_collection: FeaturePermissions.websiteScan.data_collection,
	});

	if (!config.isWebsiteScanEnabled || !config.isWebsiteScanSupported || !hasWebsiteScanDataCollectionPermissions) {
		return injectionStatus.skip;
	}

	const { [StorageKey.WebsiteScanIgnoreList]: websiteScanIgnoreList = [] } = await chrome.storage.session.get([
		StorageKey.WebsiteScanIgnoreList,
	]);
	const urlHost = new URL(url).host;

	if ((urlHost && websiteScanExcludedList.includes(urlHost)) || websiteScanIgnoreList.includes(urlHost || url)) {
		return injectionStatus.skip;
	}

	return injectionStatus.websiteScan;
}

async function injectWebsiteScanScript(tabId, tabUrl, isTabLoaded = false) {
	const currentTabState = tabsState.get(tabId);
	const frames = await chrome.webNavigation.getAllFrames({ tabId });

	frames?.forEach(async ({ frameId }) => {
		if (currentTabState.loadedFrames.includes(frameId)) {
			return;
		}

		try {
			const [{ result: executionResult }] = await chrome.scripting.executeScript({
				target: { tabId, frameIds: [frameId] },
				func: runWebsiteScan,
				args: [{ tabUrl, frameId, shouldScanIframesWithSpecialSrc: isChrome }],
				injectImmediately: true,
			});

			if (executionResult?.isDocumentLoaded && !isTabLoaded) {
				currentTabState.loadedFrames.push(frameId);
			}
		} catch (error) {
			
		}
	});

	if (isTabLoaded) {
		currentTabState.loadedFrames = [];
	}

	currentTabState.websiteScanTimeoutId = -1;
}

async function injectLlmScanScript(tabId, observerFile) {
	const [{ result: isAlreadyInjected }] = await chrome.scripting.executeScript({
		target: { tabId },
		func: () => {
			if (window.isLlmScanLoaded) {
				return true;
			}

			window.isLlmScanLoaded = true;

			return false;
		},
	});

	if (isAlreadyInjected) {
		return;
	}

	const filesList = [
		"./contentScripts/_shared/constants.js",
		"./contentScripts/_shared/utils/createStyledShadowDom.js",
		"./contentScripts/_shared/components/Tooltip/style.js",
		"./contentScripts/_shared/components/Tooltip/index.js",
		"./contentScripts/_shared/components/DetectionTooltip/style.js",
		"./contentScripts/_shared/components/DetectionTooltip/index.js",
		"./contentScripts/llmScan/constants.js",
		"./contentScripts/llmScan/utils/generateId.js",
		"./contentScripts/llmScan/utils/generateElementHash.js",
		"./contentScripts/llmScan/observers/InteractionTracker.js",
		"./contentScripts/llmScan/observers/Base.js",
		`./contentScripts/llmScan/observers/${observerFile}`,
		"./contentScripts/llmScan/scanners/Base.js",
		"./contentScripts/llmScan/scanners/UrlScanner.js",
		"./contentScripts/llmScan/scanners/ScriptScanner.js",
		"./contentScripts/llmScan/QueueStore.js",
		"./contentScripts/llmScan/ui/style.js",
		"./contentScripts/llmScan/ui/components/InfoTooltip/style.js",
		"./contentScripts/llmScan/ui/components/InfoTooltip/index.js",
		"./contentScripts/llmScan/ui/components/StateIndicator/style.js",
		"./contentScripts/llmScan/ui/components/StateIndicator/index.js",
		"./contentScripts/llmScan/ui/GuiDrawer.js",
		"./contentScripts/llmScan/LLMScanManager.js",
	];

	try {
		await chrome.scripting.executeScript({
			target: { tabId },
			files: filesList,
		});

		await chrome.scripting.insertCSS({
			target: { tabId },
			files: ["./contentScripts/llmScan/ui/style.css"],
		});
	} catch (injectionError) {
		await chrome.scripting.executeScript({
			target: { tabId },
			func: () => {
				window.isLlmScanLoaded = false;
			},
		});

		
	}
}

async function injectContentScript(tabId, tabUrl, tabLoadingStatus) {
	if (!tabLoadingStatus) {
		return;
	}

	if (!isProductActive) {
		return;
	}

	const { isGranted: hasAllOriginsPermissions } = await checkPermissions({
		origins: [HostPermission.allUrls],
	});

	if (!hasAllOriginsPermissions) {
		return;
	}

	const scriptToInjectStatus = await getInjectionStatus(tabId, tabUrl);

	const secureSearchFiles = [
		"./secure-search/styles/iconStyles.js",
		"./secure-search/styles/popupStyles.js",
		"./secure-search/common.js",
	];

	try {
		switch (scriptToInjectStatus) {
			case injectionStatus.secureSearchGoogle:
				if (tabLoadingStatus === loadingStatus.complete) {
					chrome.scripting.executeScript({
						target: { tabId: tabId },
						files: [...secureSearchFiles, "./secure-search/g-search.js"],
					});

					chrome.scripting.insertCSS({
						target: { tabId },
						files: ["./secure-search/styles/host.css"],
					});
				}
				break;

			case injectionStatus.secureSearchBing:
				if (tabLoadingStatus === loadingStatus.complete) {
					chrome.scripting.executeScript({
						target: { tabId: tabId },
						files: [...secureSearchFiles, "./secure-search/b-search.js"],
					});

					chrome.scripting.insertCSS({
						target: { tabId },
						files: ["./secure-search/styles/host.css"],
					});
				}
				break;

			case injectionStatus.websiteScan: {
				if (!tabsState.has(tabId)) {
					tabsState.set(tabId, { loadedFrames: [] });
				}

				const currentTabState = tabsState.get(tabId);

				if (tabLoadingStatus === loadingStatus.loading) {
					const tabUrlWithoutAnchor = tabUrl?.match(/(^[^#]*)/)[0];

					if (currentTabState.url !== tabUrlWithoutAnchor || currentTabState.websiteScanTimeoutId === -1) {
						currentTabState.url = tabUrlWithoutAnchor;
						currentTabState.loadedFrames = [];
						clearTimeout(currentTabState.websiteScanTimeoutId);
						currentTabState.websiteScanTimeoutId = setTimeout(() => {
							injectWebsiteScanScript(tabId, tabUrl);
						}, 6000);

						try {
							await chrome.tabs.sendMessage(tabId, { cmd: "website-scan" }, { frameId: 0 });
						} catch {
							await chrome.scripting.executeScript({
								target: { tabId },
								func: addWebsiteScanListener,
								injectImmediately: true,
							});
						}
					}
				} else {
					clearTimeout(currentTabState.websiteScanTimeoutId);
					currentTabState.websiteScanTimeoutId = setTimeout(() => {
						injectWebsiteScanScript(tabId, tabUrl, true);
					}, 2000);
				}
				break;
			}

			case injectionStatus.llmScanChatgpt: {
				if (tabLoadingStatus !== loadingStatus.complete) {
					break;
				}

				await injectLlmScanScript(tabId, "ChatGPT.js");

				break;
			}

			case injectionStatus.llmScanCopilot: {
				if (tabLoadingStatus !== loadingStatus.complete) {
					break;
				}

				await injectLlmScanScript(tabId, "Copilot.js");

				break;
			}

			default:
				break;
		}
	} catch (error) {
		
	}
}

function removeTabStateItem(tabId) {
	if (!tabsState.has(tabId)) {
		return;
	}

	clearTimeout(tabsState.get(tabId).websiteScanTimeoutId);
	tabsState.delete(tabId);
}
