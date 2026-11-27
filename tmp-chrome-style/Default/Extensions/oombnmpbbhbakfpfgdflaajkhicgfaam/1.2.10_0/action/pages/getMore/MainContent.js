class MainContent extends BaseComponent {
	#featureSectionInfo = [
		{
			name: "llmScan",
			shouldShow: async (config) => {
				return config.isLlmScanSupported;
			},
			title: chrome.i18n.getMessage("get_more_page_ai_conversation_security_title"),
			description: chrome.i18n.getMessage("get_more_page_ai_conversation_security_description"),
			iconSrc: "../../assets/icons.svg#ai-conversation-security-icon",
			previewImageSrc: "../../assets/ai-conversation-security-preview.png",
			previewImageAlt: chrome.i18n.getMessage("info_page_ai_conversation_security_preview_image_alt"),
			learnMoreLink: (config) => GetHelpLink(config.productType, config.productVersion),
		},
		{
			name: "websiteScan",
			shouldShow: async (config) => {
				return config.isWebsiteScanSupported;
			},
			title: chrome.i18n.getMessage("get_more_page_website_security_inspector_title"),
			description: chrome.i18n.getMessage("get_more_page_website_security_inspector_description"),
			iconSrc: "../../assets/icons.svg#website-security-inspector",
			previewImageSrc: "../../assets/website-security-inspector-preview.png",
			previewImageAlt: chrome.i18n.getMessage("info_page_website_security_inspector_preview_image_alt"),
			learnMoreLink: (config) => GetHelpLink(config.productType, config.productVersion),
		},
	];

	/**
	 * @param {Object} props
	 * @param {Object} props.config
	 */
	constructor(props) {
		super(props);

		this.init();
	}

	init() {
		const allRequiredPermissionsPromise = getAllRequiredPermissions();

		this.allowAccessSection = new AllowAccessSection({
			title: chrome.i18n.getMessage("get_more_page_allow_access_section_title"),
			description: chrome.i18n.getMessage("get_more_page_allow_access_section_description"),
			onButtonClick: async () => {
				chrome.runtime.sendMessage({
					msg: "get_more_page_ask_permissions",
				});

				const allRequiredPermissions = await allRequiredPermissionsPromise;
				const isPermissionGranted = await chrome.permissions.request(getRequestablePermissions(allRequiredPermissions));

				if (isPermissionGranted) {
					chrome.runtime.sendMessage({
						msg: "get_more_page_grant_permissions",
					});
				}
			},
			isVisible: true,
		});

		this.setAllowAccessSectionVisibility();

		chrome.permissions.onAdded.addListener((permissions) => {
			this.setAllowAccessSectionVisibility();
		});

		chrome.permissions.onRemoved.addListener((permissions) => {
			this.setAllowAccessSectionVisibility();
		});

		this.render();
	}

	async setAllowAccessSectionVisibility() {
		const allRequiredPermissions = await getAllRequiredPermissions();
		const permissionsCheck = await chrome.runtime.sendMessage({
			msg: "check-permissions",
			permissions: allRequiredPermissions,
		});

		this.allowAccessSection.props.isVisible = !permissionsCheck?.isGranted || false;
	}

	render() {
		const element = document.createElement("div");
		element.classList.add("main-content", "container");

		const featuresSection = document.createElement("div");
		featuresSection.className = "features-section";

		this.#featureSectionInfo.forEach(async (feature) => {
			const shouldShow = await feature.shouldShow(this.props.config);

			if (!shouldShow) {
				return;
			}

			const featureInfo = new FeatureInfo({
				title: feature.title,
				description: feature.description,
				iconSrc: feature.iconSrc,
				previewImageSrc: feature.previewImageSrc,
				previewImageAlt: feature.previewImageAlt,
				learnMoreLink: feature.learnMoreLink(this.props.config),
			});

			featuresSection.appendChild(featureInfo.node);
		});

		element.appendChild(this.allowAccessSection.node);
		element.appendChild(featuresSection);

		this.node.appendChild(element);
	}
}
