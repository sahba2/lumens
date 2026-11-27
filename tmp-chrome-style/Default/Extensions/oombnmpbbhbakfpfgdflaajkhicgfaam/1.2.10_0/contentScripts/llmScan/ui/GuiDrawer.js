class GuiDrawer {
	static iconStates = StateIndicator.iconStates;
	static tooltipStatus = {
		warning: "warning",
		bad: "bad",
		badScript: "bad-script",
	};

	icons = [];
	stateIndicator = new StateIndicator();
	detectionTooltip = new DetectionStatusTooltip();

	observedThreadContainer = null;
	rafId = null;
	updateScheduled = false;
	containerResizeObserver = null;
	iconResizeObserver = null;
	iconSizes = new WeakMap();

	constructor() {
		this.containerResizeObserver = new ResizeObserver(this.scheduleUpdatePositions);
		this.iconResizeObserver = new ResizeObserver((entries) => {
			for (const entry of entries) {
				const previousSize = this.iconSizes.get(entry.target);
				const { width, height } = entry.contentRect;
				this.iconSizes.set(entry.target, { width, height });

				if (!previousSize || (previousSize.width === width && previousSize.height === height)) {
					continue;
				}

				const icon = this.icons.find((icon) => icon.element === entry.target);

				if (icon) {
					this.updateIconPosition(icon);
				}
			}
		});

		this.ensureThreadContainerObserved();
	}

	scheduleUpdatePositions = () => {
		if (this.updateScheduled) {
			return;
		}

		this.updateScheduled = true;
		this.rafId = requestAnimationFrame(() => {
			this.updateScheduled = false;
			this.updateAllPositions();
		});
	};

	onDomMutated() {
		this.ensureThreadContainerObserved();
	}

	syncStateIndicator(hasMainPageHeader, providerName) {
		if (providerName !== PROVIDER_NAME.copilot) {
			return;
		}

		for (const shadowHost of document.querySelectorAll(".bpsShadowHost")) {
			if (!shadowHost.shadowRoot?.querySelector(".state-indicator")) {
				continue;
			}

			if (shadowHost.classList.contains("copilot") !== hasMainPageHeader) {
				shadowHost.classList.toggle("copilot", hasMainPageHeader);
			}
		}
	}

	ensureThreadContainerObserved() {
		const threadContainer = document.querySelector(ConversationObserver.selectors.newChatIdentifierContainer);

		if (!threadContainer || threadContainer === this.observedThreadContainer) {
			return;
		}

		if (this.observedThreadContainer) {
			this.containerResizeObserver.unobserve(this.observedThreadContainer);
			this.iconResizeObserver.disconnect();
			this.icons = [];
		}

		this.observedThreadContainer = threadContainer;
		this.containerResizeObserver.observe(threadContainer);

		this.scheduleUpdatePositions();
	}

	get currentState() {
		return this.stateIndicator.currentState;
	}

	drawIcon(element, providerName, isDarkMode) {
		this.stateIndicator.draw(element, providerName, isDarkMode);
	}

	changeStateIndicatorVisibility() {
		this.stateIndicator.changeElementVisibility();
	}

	setIconState(providerName, state = GuiDrawer.iconStates.default) {
		this.stateIndicator.setState(providerName, state);
	}

	showTooltip(status, targetElement = this.stateIndicator.element) {
		switch (status) {
			case GuiDrawer.tooltipStatus.warning:
				this.detectionTooltip.show(targetElement, {
					status: DetectionStatusTooltip.status.warning,
					text: chrome.i18n.getMessage("ai_conversation_security_detection_result_warning"),
				});

				break;
			case GuiDrawer.tooltipStatus.bad:
				this.detectionTooltip.show(targetElement, {
					status: DetectionStatusTooltip.status.bad,
					text: chrome.i18n.getMessage("ai_conversation_security_detection_result_bad"),
				});

				break;
			case GuiDrawer.tooltipStatus.badScript:
				this.detectionTooltip.show(targetElement, {
					status: DetectionStatusTooltip.status.bad,
					text: chrome.i18n.getMessage("ai_conversation_security_detection_result_bad_script"),
				});

				break;
			default:
				break;
		}
	}

	markDetections(elements, type, category = DETECTION_CATEGORY.bad) {
		const isBad = category === DETECTION_CATEGORY.bad;
		const tooltipStatus = isBad ? DetectionStatusTooltip.status.bad : DetectionStatusTooltip.status.warning;
		const tooltipText =
			type === DETECTION_TYPE.scripts
				? chrome.i18n.getMessage("ai_conversation_security_detection_result_bad_script")
				: isBad
					? chrome.i18n.getMessage("ai_conversation_security_detection_result_bad")
					: chrome.i18n.getMessage("ai_conversation_security_detection_result_warning");

		for (const element of elements) {
			if (element.dataset.bpsLlmScanDetection) {
				continue;
			} else {
				element.dataset.bpsLlmScanDetection = category;
			}

			const [shadowHost, shadowRoot] = this.createShadowElements();
			const logo = document.createElement("img");

			element.parentElement?.insertBefore(shadowHost, element.nextSibling);

			const stylingData = this.getStylingData(element, shadowHost);

			this.addDatasetsToElement(element, stylingData);
			this.styleLogo(stylingData, isBad, logo);
			this.addListenersToLogo(logo, tooltipStatus, tooltipText);

			shadowRoot.appendChild(logo);

			this.icons.push({ logo, element, shadowHost, isBad });
			this.iconResizeObserver.observe(element);
		}
	}

	isOutlineHeightSameOrSmallerThanIcon(stylingData) {
		return (
			Math.round(stylingData.elementRect.height + (stylingData.outlineOffset + stylingData.borderWidth) * 2) <=
			stylingData.iconSize
		);
	}

	addDatasetsToElement(element, stylingData) {
		element.dataset.bpsLlmScanIconSide = stylingData.htmlDirection === "ltr" ? "right" : "left";
		element.dataset.bpsLlmScanIconPosition = stylingData.hasOuterSpace ? "outside" : "inside";

		if (this.isOutlineHeightSameOrSmallerThanIcon(stylingData)) {
			element.dataset.bpsLlmScanIconHeightMatch = "true";
		}
	}

	getStylingData(element, shadowHost) {
		const iconSize = 28;
		const outlineOffset = 3;
		const borderWidth = 2;
		const elementRect = element.getBoundingClientRect();
		const shadowHostRect = shadowHost.getBoundingClientRect();
		const safetyMargin = 20;
		const htmlDirection = document.documentElement.getAttribute("dir");
		const hasOuterSpace = !this.isAreaBlockedOnSide(element, htmlDirection, iconSize + safetyMargin);

		return { iconSize, elementRect, shadowHostRect, outlineOffset, borderWidth, hasOuterSpace, htmlDirection };
	}

	createShadowElements() {
		const [shadowHost, shadowRoot] = createStyledShadowDom(detectionMarkStylesCSS);
		shadowHost.className = "detection-mark";

		for (const eventType of ["mouseenter", "mouseleave", "mouseover", "mouseout"]) {
			shadowHost.addEventListener(
				eventType,
				(e) => {
					e.stopImmediatePropagation();

					if (!e.bubbles) {
						return;
					}

					e.stopPropagation();
				},
				{ capture: true },
			);
		}

		return [shadowHost, shadowRoot];
	}

	styleLogo(stylingData, isBad, logo) {
		const { elementRect, shadowHostRect, outlineOffset, borderWidth, hasOuterSpace, htmlDirection } = stylingData;

		if (!logo.classList.contains("detection-mark__logo")) {
			logo.className = "detection-mark__logo";
			logo.src = isBad
				? chrome.runtime.getURL("contentScripts/llmScan/ui/assets/detection_bad.svg")
				: chrome.runtime.getURL("contentScripts/llmScan/ui/assets/detection_warning.svg");
			logo.alt = "";
		}

		logo.style.top = `${elementRect.top - shadowHostRect.top - outlineOffset - borderWidth}px`;

		logo.style.left =
			htmlDirection === "rtl"
				? `${elementRect.left - shadowHostRect.left - outlineOffset}px`
				: `${elementRect.right - shadowHostRect.left + outlineOffset}px`;

		logo.dataset.bpsLlmScanIconSide = htmlDirection === "ltr" ? "right" : "left";

		logo.dataset.bpsLlmScanIconPosition = hasOuterSpace ? "outside" : "inside";

		if (this.isOutlineHeightSameOrSmallerThanIcon(stylingData)) {
			logo.dataset.bpsLlmScanIconHeightMatch = "true";
		}
	}

	addListenersToLogo(logo, tooltipStatus, tooltipText) {
		logo.addEventListener("mouseenter", (event) => {
			event.stopImmediatePropagation();

			this.detectionTooltip.show(logo, { status: tooltipStatus, text: tooltipText });
		});

		logo.addEventListener("mouseleave", () => {
			this.detectionTooltip.hide();
		});
	}

	updateIconPosition(icon) {
		if (!icon.element.isConnected || !icon.shadowHost.isConnected) {
			this.iconResizeObserver.unobserve(icon.element);
			this.iconSizes.delete(icon.element);
			this.icons = this.icons.filter((trackedIcon) => trackedIcon !== icon);
			return;
		}

		const stylingData = this.getStylingData(icon.element, icon.shadowHost);
		this.addDatasetsToElement(icon.element, stylingData);
		this.styleLogo(stylingData, icon.isBad, icon.logo);
	}

	updateAllPositions() {
		this.icons.forEach((icon) => this.updateIconPosition(icon));
	}

	getClippingParent(element) {
		let parent = element.parentElement;

		while (parent) {
			const style = getComputedStyle(parent);
			const clipsX = ["hidden", "auto", "scroll", "clip"].includes(style.overflowX);

			if (clipsX) {
				return parent;
			}

			parent = parent.parentElement;
		}

		return null;
	}

	getEffectiveBoundaryRect(element) {
		const parent = this.getClippingParent(element);

		if (parent) {
			const parentRect = parent.getBoundingClientRect();

			return {
				left: Math.max(0, parentRect.left),
				right: Math.min(window.innerWidth, parentRect.right),
				top: Math.max(0, parentRect.top),
				bottom: Math.min(window.innerHeight, parentRect.bottom),
			};
		}

		return {
			left: 0,
			right: window.innerWidth,
			top: 0,
			bottom: window.innerHeight,
		};
	}

	isBlocking(hitElement) {
		const isNativeInteractive = ["BUTTON", "A", "INPUT", "SELECT", "TEXTAREA", "DETAILS"].includes(hitElement.tagName);

		const hasInteractiveRole = ["button", "link", "checkbox", "menuitem", "tab"].includes(
			hitElement.getAttribute("role"),
		);

		return isNativeInteractive || hasInteractiveRole;
	}

	isAreaBlockedOnSide(element, dir, neededWidth, step = 4) {
		const rect = element.getBoundingClientRect();
		const boundary = this.getEffectiveBoundaryRect(element);
		const top = Math.max(rect.top + 1, boundary.top + 1);
		const bottom = Math.min(rect.bottom - 1, boundary.bottom - 1);

		for (let deltaX = 4; deltaX <= neededWidth; deltaX += step) {
			let xAxisPoint;

			if (dir === "rtl") {
				xAxisPoint = rect.left - deltaX;

				if (xAxisPoint < boundary.left || xAxisPoint <= 0) {
					return true;
				}
			} else {
				xAxisPoint = rect.right + deltaX;

				if (xAxisPoint > boundary.right || xAxisPoint >= window.innerWidth) {
					return true;
				}
			}

			const yStepCount = Math.ceil(bottom - top);

			for (let yStep = 0; yStep <= yStepCount; yStep += 1) {
				const yAxisPoint = top + Math.min(yStep, bottom - top);
				const hit = document.elementFromPoint(xAxisPoint, yAxisPoint);

				if (hit && hit !== element && !element.contains(hit)) {
					if (this.isBlocking(hit)) {
						return true;
					}
				}
			}
		}

		return false;
	}
}
