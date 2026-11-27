const interactionTypeBySelector = {
	"button[cdkoverlayorigin]": INTERACTION_TYPE.citationPill,
};

class ConversationObserver extends BaseConversationObserver {
	static selectors = {
		newChatIdentifierContainer: "#m365-copilot-app-layout-content",
		codeBlocks: ".scriptor-component-code-block [data-virtualized-code-find-root]",
		codeBlockLines: "[data-line-index]",
		codeBlockContainer: ["div[role='group']:has(.scriptor-component-code-block)"],
		groupedCitationButtons: "button[data-grouped-citations]",
		groupedCitationsAttribute: "data-grouped-citations",
	};

	name = PROVIDER_NAME.copilot;

	selectors = {
		promptInputContainer: ["div>#m365-chat-input-shared-container"],
		mainPageHeader: "#greeting",
		response: ".fai-CopilotMessage",
		responseLoadedIndicator: "[data-testid='CopyButtonContainerTestId'] button",
		prompt: "[data-testid='chatQuestion']",
		additionalContentList: [
			"[data-testid='search-widget-item']",
			"button[data-testid='image-preview-close'] ~ div",
			"[data-testid='chromePrimarySpaceTestId']",
		],
		additionalContentWrappers: [".fui-PopoverSurface"],
	};

	shouldScanNextResponse = false;

	constructor({
		onNewConversation,
		onPageOpened,
		onResponseStarted,
		onError,
		onDomMutated,
		onMainPageHeader,
		onMainPageHeaderState,
	} = {}) {
		super({
			onNewConversation,
			onPageOpened,
			onResponseStarted,
			onError,
			onDomMutated,
			onMainPageHeader,
		});
		this.onMainPageHeaderState = onMainPageHeaderState;
	}

	isResponseComplete(responseNode) {
		if (responseNode.querySelector(this.selectors.responseLoadedIndicator) !== null) {
			return true;
		}

		return false;
	}

	detectAdditionalContent(addedNodes, removedNodes) {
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

	detectNewConversation(addedNodes, removedNodes) {
		this.checkNavigationState(removedNodes);

		return this.checkForNewResponse(addedNodes);
	}

	checkNavigationState(removedNodes) {
		for (const node of removedNodes) {
			if (
				node.nodeType !== Node.ELEMENT_NODE ||
				(!node.querySelector(this.selectors.mainPageHeader) && !node.matches(this.selectors.mainPageHeader))
			) {
				continue;
			}

			this.shouldScanNextResponse = true;

			return;
		}
	}

	checkForNewResponse(addedNodes) {
		for (const node of addedNodes) {
			if (node.nodeType !== Node.ELEMENT_NODE) {
				continue;
			}

			let newResponse;

			const latestResponse = [...document.querySelectorAll(this.selectors.response)].at(-1);
			newResponse = node.matches(this.selectors.response)
				? node
				: [...node.querySelectorAll(this.selectors.response)].at(-1);

			if (newResponse !== latestResponse) {
				newResponse = null;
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

	checkElementDetectionValidity() {
		this.onMainPageHeaderState?.(document.querySelector(this.selectors.mainPageHeader) !== null);
	}
}
