const interactionTypeBySelector = {
	"button[aria-label='Sources']": INTERACTION_TYPE.sources, // TODO: replace languege-specific aria-label with data attribute if possible
	"span[data-testid='webpage-citation-pill'], div[data-radix-popper-content-wrapper]": INTERACTION_TYPE.citationPill,
	"span.whitespace-normal": INTERACTION_TYPE.textLink,
	"div.animate-pulse, button[aria-label='Previous image'], button[aria-label='Next image']": INTERACTION_TYPE.image,
	"div[data-testid='businesses-map-widget']": INTERACTION_TYPE.map,
};

/**
 * ChatGPT-specific conversation observer
 */
class ConversationObserver extends BaseConversationObserver {
	static observedAttributes = ["data-message-complete"];

	static selectors = {
		codeBlocks: "#code-block-viewer, code, .chatgpt-code-scrollport",
		codeBlockContainer: [
			"[role='dialog']:has(#code-block-viewer)",
			"pre:has(#code-block-viewer)",
			"pre:has(code)",
			"[data-code-block]",
		],
		newChatIdentifierContainer: "#thread",
	};

	name = PROVIDER_NAME.chatgpt;

	selectors = {
		promptInputContainer: [
			"#thread-bottom form",
			".wm-app-scrollToBottomAnchor :has(> form)",
			"[data-scroll-to-bottom-anchor] :has(> form)",
			"div:has(> form[data-mobile-composer])",
			"form[data-chatgpt-composer]",
		],
		prompt: '[data-turn="user"], [data-message-role="user"], div:has(> h4 + div [data-user-message-bubble])',
		response:
			'[data-turn="assistant"], [data-message-role="assistant"][data-message-complete], [data-chatgpt-selection-conversation-id]',
		mainPageHeader:
			"h1 div.text-pretty, [data-splash-headline-option], h1.text-page-header, .wm-app-desktopLandingHeading, [data-mobile-landing-heading]",
		responseLoadedIndicator:
			'[data-testid="copy-turn-action-button"], ol > [data-message-role="assistant"]:last-child [data-assistant-message-actions], [data-assistant-message-actions], .turn-action-controls',
		multipleResponseIndicator: "button[data-testid='paragen-prefer-response-button']",
		imageModalWindowSource: "footer a",
		additionalContentList: [
			"div[slot='content']",
			"#modal-chat-screen-entity-flyout",
			"div[data-radix-popper-content-wrapper]",
			"#modal-image-gen-lightbox",
			"#modal-code-execution",
			"#modal-search-results",
			"article ol",
			"[data-summary-panel-variant='summary']",
			"[role='dialog']",
		],
		conversationContainer: "[data-talvt-turn-state]",
		conversationContainerStateAttribute: "data-talvt-turn-state",
	};

	constructor({ onNewConversation, onPageOpened, onResponseStarted, onError, onDomMutated, onMainPageHeader } = {}) {
		super({ onNewConversation, onPageOpened, onResponseStarted, onError, onDomMutated, onMainPageHeader });
		this.detectInputField();
	}

	isResponseComplete(responseNode) {
		if (responseNode.innerText === "") {
			return false;
		}

		if (
			responseNode.querySelector(this.selectors.responseLoadedIndicator) !== null ||
			responseNode.querySelectorAll(this.selectors.multipleResponseIndicator).length > 1
		) {
			return true;
		}

		const conversationContainer = responseNode.closest(this.selectors.conversationContainer);

		if (
			conversationContainer !== null &&
			conversationContainer.getAttribute(this.selectors.conversationContainerStateAttribute) === "complete"
		) {
			return true;
		}

		return false;
	}

	detectAdditionalContent(addedNodes) {
		for (const node of addedNodes) {
			if (node.nodeType !== Node.ELEMENT_NODE) {
				continue;
			}

			const additionalContentSelectorsStr = this.selectors.additionalContentList.join(", ");
			const additionalContent = node.matches(additionalContentSelectorsStr)
				? node
				: node.querySelector(additionalContentSelectorsStr) || node.closest(additionalContentSelectorsStr) || null;

			if (!additionalContent) {
				continue;
			}

			return additionalContent;
		}

		return null;
	}

	detectNewConversation(addedNodes) {
		return this.checkForNewResponse(addedNodes);
	}

	checkForNewResponse(addedNodes) {
		for (const node of addedNodes) {
			if (node.nodeType !== Node.ELEMENT_NODE) {
				continue;
			}

			let newResponse;

			if (
				node.matches(this.selectors.response) &&
				[...document.querySelectorAll(this.selectors.response)].at(-1) === node
			) {
				newResponse = node;
			} else {
				newResponse = [...node.querySelectorAll(this.selectors.response)].at(-1);
			}

			if (!newResponse) {
				continue;
			}

			if (newResponse) {
				return newResponse;
			}

			if (node.matches(this.selectors.response)) {
				return node;
			}

			const responseInAddedNode = node.querySelector(this.selectors.response);

			if (responseInAddedNode && !node.querySelector(this.selectors.prompt)) {
				return responseInAddedNode;
			}
		}

		return null;
	}

	handleHrefChange(element) {
		Object.keys(element.dataset).forEach((key) => {
			if (key.includes("bpsLlmScan")) {
				delete element.dataset[key];
			}
		});

		const sibling = element.parentElement?.querySelector(":scope > .detection-mark");

		if (sibling) {
			sibling.remove();
		}
	}

	initializeElementObserver(element) {
		let currentHref = element.getAttribute("href");

		const elementObserver = new MutationObserver((mutations) => {
			mutations.forEach((mutation) => {
				if (mutation.type === "attributes" && mutation.attributeName === "href") {
					const targetElement = mutation.target;
					const newHref = targetElement.getAttribute("href");

					if (newHref !== currentHref) {
						currentHref = newHref;
						this.handleHrefChange(targetElement);
					}
				}
			});
		});

		element.isObserved = true;
		elementObserver.observe(element, { attributes: true });
	}

	checkElementDetectionValidity() {
		const imageModalWindowSourceElement = document.querySelector(this.selectors.imageModalWindowSource);

		if (imageModalWindowSourceElement && !imageModalWindowSourceElement.isObserved) {
			this.initializeElementObserver(imageModalWindowSourceElement);
		}
	}
}
