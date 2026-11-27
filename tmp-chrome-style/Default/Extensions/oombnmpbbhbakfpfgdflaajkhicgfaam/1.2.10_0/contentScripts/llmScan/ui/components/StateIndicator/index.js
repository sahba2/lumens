class StateIndicator {
	static iconStates = {
		default: "default",
		notifying: "notifying",
		scanning: "scanning",
		badResult: "bad-result",
		warningResult: "warning-result",
		goodResult: "good-result",
	};

	constructor() {
		this.element = null;
		this.notifyingClickHandler = null;
		this.infoTooltip = new InfoTooltip();
	}

	get currentState() {
		return this.element?.dataset?.state || StateIndicator.iconStates.default;
	}

	draw(parentElement, providerName, isDarkMode) {
		if (this.doesStateIndicatorExist()) {
			return;
		}

		if (providerName === PROVIDER_NAME.copilot) {
			parentElement = parentElement.parentElement;
		}

		const isDomExpected = true; // this.isDomExpected(providerName, parentElement);

		if (!isDomExpected) {
			return;
		}

		const [shadowHost, shadowRoot] = createStyledShadowDom(stateIndicatorIconStylesCSS);
		this.shadowHost = shadowHost;

		if (providerName === PROVIDER_NAME.copilot) {
			shadowHost.classList.add("copilot");
		}

		const iconElem = document.createElement("div");
		iconElem.className = isDarkMode ? "state-indicator dark-mode" : "state-indicator";

		shadowRoot.appendChild(iconElem);
		parentElement.appendChild(shadowHost);

		const previousElementState = this.element?.dataset?.state || StateIndicator.iconStates.default;

		if (previousElementState === StateIndicator.iconStates.scanning) {
			iconElem.dataset.state = StateIndicator.iconStates.scanning;
		}

		this.element = iconElem;

		this.changeExternalStyles(providerName, parentElement);
		this.adjustElementStyle(providerName, this.element.dataset.state);

		this.notifyingClickHandler = null;
	}

	setState(providerName, state = StateIndicator.iconStates.default) {
		if (!this.element) {
			return;
		}

		if (
			this.element.dataset.state === StateIndicator.iconStates.notifying &&
			state !== StateIndicator.iconStates.notifying
		) {
			chrome.storage.local.get("cfg").then(({ cfg }) => {
				if (!cfg || cfg.isLlmScanFirstVisitDone) {
					return;
				}

				cfg.isLlmScanFirstVisitDone = true;

				chrome.storage.local.set({ cfg: cfg });
			});
		}

		if (state !== StateIndicator.iconStates.notifying && this.notifyingClickHandler) {
			this.element.removeEventListener("click", this.notifyingClickHandler);
			this.notifyingClickHandler = null;
		}

		if (state === StateIndicator.iconStates.notifying && !this.notifyingClickHandler) {
			this.addNotifyingClickEventListener(providerName);
		}

		this.element.dataset.state = state;

		this.adjustElementStyle(providerName, state);
	}

	changeExternalStyles(providerName, parentElement) {
		const iconState = this.element.dataset.state || StateIndicator.iconStates.default;

		switch (providerName) {
			case PROVIDER_NAME.chatgpt:
				this.applyParentDisplayStyle(parentElement);
				this.observeParentStyleChanges(parentElement);

				const isFormElement = parentElement.matches("form");

				let inputContainer = isFormElement
					? parentElement
					: parentElement.querySelector("form") || parentElement.children[1];

				if (inputContainer === this.shadowHost) {
					inputContainer = parentElement.children[0];
				}

				if (!inputContainer) {
					break;
				}

				if (iconState === StateIndicator.iconStates.notifying) {
					inputContainer.style.width = "calc(100% - 88px)";
				} else if (iconState === StateIndicator.iconStates.default) {
					inputContainer.style.width = "calc(100% - 54px)";
				} else {
					inputContainer.style.width = "calc(100% - 56px)";
				}

				if (isFormElement) {
					inputContainer.style.flexDirection = "row";
				}

				break;

			case PROVIDER_NAME.copilot:
				parentElement.style.display = "flex";
				parentElement.style.flexDirection = "row";

				break;

			default:
				break;
		}
	}

	applyParentDisplayStyle(parentElement) {
		if (parentElement.style.display !== "flex") {
			parentElement.style.display = "flex";
		}
	}

	observeParentStyleChanges(parentElement) {
		if (this.parentStyleObserver) {
			this.parentStyleObserver.disconnect();
		}

		this.parentStyleObserver = new MutationObserver(() => {
			this.applyParentDisplayStyle(parentElement);
		});

		this.parentStyleObserver.observe(parentElement, { attributes: true, attributeFilter: ["style"] });
	}

	isDomExpected(providerName, parentElement) {
		switch (providerName) {
			case PROVIDER_NAME.chatgpt:
				if (parentElement.children.length !== 2) {
					return false;
				}

				const secondChild = parentElement.children[1];

				if (!(secondChild.querySelector("#prompt-textarea") || secondChild.querySelector("[name='prompt-textarea']"))) {
					return false;
				}

				return true;

			default:
				return true;
		}
	}

	addNotifyingClickEventListener(providerName) {
		if (this.notifyingClickHandler) {
			return;
		}

		this.notifyingClickHandler = () => {
			this.infoTooltip.show(this.element);
			this.setState(providerName, StateIndicator.iconStates.default);
		};

		this.element.addEventListener("click", this.notifyingClickHandler);
	}

	changeElementVisibility() {
		this.element.classList.toggle("hidden");
	}

	adjustElementStyle(providerName, state = null) {
		if (providerName === PROVIDER_NAME.copilot) {
			this.element.style.position = "relative";
			this.element.style.marginBottom = "0";

			if (state === StateIndicator.iconStates.notifying) {
				this.element.style.top = "-30px";
			}

			if (state !== StateIndicator.iconStates.notifying) {
				this.element.style.top = "0px";
			}
		}
	}

	doesStateIndicatorExist() {
		const shadowHosts = document.querySelectorAll(".bpsShadowHost");

		for (const shadowHost of shadowHosts) {
			if (shadowHost.shadowRoot?.querySelector(".state-indicator")) {
				return true;
			}
		}

		return false;
	}
}
