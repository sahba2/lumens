/**
 * Base ConversationObserver class for LLM platforms.
 */
class BaseConversationObserver {
	static observedAttributes = [];

	name = "base";
	selectors = {};
	pendingDetails = {};
	inputFieldDetected = false;
	detectedInputFieldElement = null;
	isLlmScanEnabled = true;
	detailElementRegistry = new WeakMap();

	constructor({
		onNewConversation,
		onPageOpened,
		onResponseStarted,
		onError,
		onDomMutated,
		onMainPageHeader,
		isLlmScanEnabled = true,
	} = {}) {
		if (!onNewConversation || typeof onNewConversation !== "function") {
			throw new Error("onNewConversation callback is required");
		}

		this.onNewConversation = onNewConversation;
		this.onError = onError;
		this.onPageOpened = onPageOpened;
		this.onResponseStarted = onResponseStarted;
		this.onDomMutated = onDomMutated;
		this.onMainPageHeader = onMainPageHeader;
		this.interactionTracker = new InteractionTracker();
		this.isLlmScanEnabled = isLlmScanEnabled;
		this.initializeMutationObserver();
	}

	checkElementDetectionValidity() {
		throw new Error("Subclasses must implement checkElementDetectionValidity()");
	}

	initializeMutationObserver() {
		this.mutationObserver = new MutationObserver((mutations) => {
			this.checkElementDetectionValidity();
			this.handleMutations(mutations);
		});

		const observedAttributes = this.constructor.observedAttributes ?? [];

		this.mutationObserver.observe(document.body, {
			childList: true,
			subtree: true,
			characterData: true,
			...(observedAttributes.length ? { attributes: true, attributeFilter: observedAttributes } : {}),
		});
	}

	setEnabled(isEnabled) {
		this.isLlmScanEnabled = isEnabled;
	}

	detectInputField() {
		if (this.inputFieldDetected || !this.selectors.promptInputContainer || !this.isLlmScanEnabled) {
			return;
		}

		const inputField =
			this.selectors.promptInputContainer
				.map((selector) =>
					[...document.body.querySelectorAll(selector)].find(
						(el) => el.offsetParent !== null || window.getComputedStyle(el).display === "contents",
					),
				)
				.find(Boolean) || null;

		if (!inputField) {
			
			return;
		}

		this.inputFieldDetected = true;
		this.detectedInputFieldElement = inputField;

		if (!this.detectedInputFieldElement.querySelector(".bpsShadowHost")) {
			this.onPageOpened?.(inputField);
		}
	}

	handleMutations(mutations) {
		if (!this.isLlmScanEnabled) {
			return;
		}

		this.onDomMutated?.();

		for (const mutation of mutations) {
			if (
				mutation.addedNodes.length ||
				mutation.removedNodes.length ||
				mutation.type === "attributes" ||
				mutation.target.nodeType === Node.TEXT_NODE
			) {
				const addedNodes = Array.from(mutation.addedNodes);
				const removedNodes = Array.from(mutation.removedNodes);

				if (mutation.type === "attributes" && mutation.target.nodeType === Node.ELEMENT_NODE) {
					addedNodes.push(mutation.target);
				}

				const hasMainPageHeader = addedNodes.some(
					(node) =>
						node.nodeType === Node.ELEMENT_NODE &&
						(node.matches(this.selectors.mainPageHeader) || node.querySelector(this.selectors.mainPageHeader)),
				);

				if (hasMainPageHeader) {
					this.onMainPageHeader?.();
				}

				if (
					this.inputFieldDetected &&
					removedNodes.length > 0 &&
					(!document.contains(this.detectedInputFieldElement) || this.detectedInputFieldElement.offsetParent === null)
				) {
					// ChatGPT does not automatically remove the input field from the DOM, so we need to clean up manually
					this.detectedInputFieldElement?.querySelectorAll(".bpsShadowHost").forEach((el) => el.remove());

					this.inputFieldDetected = false;
					this.detectedInputFieldElement = null;
				}

				if (!this.inputFieldDetected) {
					for (const node of addedNodes) {
						if (node.nodeType === Node.ELEMENT_NODE) {
							this.detectInputField();

							if (this.inputFieldDetected) {
								break;
							}
						}
					}
				}

				const newResponse = this.detectNewConversation(addedNodes, removedNodes);

				if (newResponse) {
					const responseId = generateId();

					if (this.onResponseStarted) {
						this.onResponseStarted(document.body);
					}

					this.interactionTracker.attach(responseId, newResponse);
					this.processNewConversation(responseId, newResponse);
				}

				if (mutation.type === "characterData" && mutation.target.parentElement) {
					addedNodes.push(mutation.target.parentElement);
				}

				const additionalContent = this.detectAdditionalContent(addedNodes, removedNodes);

				if (additionalContent) {
					this.processAdditionalContent(
						this.interactionTracker.getActiveResponseId(),
						additionalContent,
						this.interactionTracker.getActiveElement(),
					);
				}
			}
		}
	}

	findTrackedDetailAncestor(element) {
		let node = element ?? null;

		while (node) {
			if (this.detailElementRegistry.has(node)) {
				return node;
			}

			node = node.parentElement;
		}

		return null;
	}

	async processAdditionalContent(responseId, additionalContentNode, triggerElement) {
		const parentDetailElement = this.findTrackedDetailAncestor(triggerElement);
		const parentDetailId = this.detailElementRegistry.get(parentDetailElement)?.detailId ?? null;

		const selectorsStr = this.selectors.additionalContentList?.join(", ");
		const additionalContentWrappersStr = this.selectors.additionalContentWrappers?.join(", ");

		if (!selectorsStr) {
			return;
		}

		const targetElement =
			additionalContentNode.querySelector(selectorsStr) ||
			(additionalContentNode.matches(selectorsStr) ? additionalContentNode : null);

		const additionalContentWrapper = additionalContentNode.closest(additionalContentWrappersStr) || targetElement;

		if (!additionalContentWrapper) {
			return;
		}

		let trackedDetail = this.detailElementRegistry.get(additionalContentWrapper);
		const effectiveResponseId = responseId || trackedDetail?.responseId;

		if (!effectiveResponseId) {
			return;
		}

		let detailId = trackedDetail?.detailId;

		if (!detailId) {
			detailId = generateId();
			trackedDetail = { detailId, responseId, contentHash: null };

			this.detailElementRegistry.set(additionalContentWrapper, trackedDetail);
			this.interactionTracker.attach(responseId, additionalContentWrapper);
		}

		const currentContentHash = await generateElementHash(targetElement);
		const previousHash = trackedDetail.contentHash;

		if (previousHash && previousHash === currentContentHash) {
			return;
		}

		clearTimeout(this.pendingDetails[detailId]?.timeoutId);

		if (!this.pendingDetails[detailId]) {
			this.pendingDetails[detailId] = { element: targetElement, timeoutId: null };
		}

		const scheduleProcessing = (respId, dId) => {
			this.pendingDetails[dId].timeoutId = setTimeout(() => {
				trackedDetail.contentHash = currentContentHash;

				delete this.pendingDetails[dId];

				this.onNewConversation({
					conversationId: respId,
					detailId: dId,
					detail: additionalContentNode,
					parentDetailId,
					triggerElement,
				});
			}, OBSERVER_TIMING.detailProcessingDelay);
		};

		scheduleProcessing(effectiveResponseId, detailId);
	}

	async processNewConversation(responseId, responseNode) {
		try {
			await this.waitForResponseCompletion(responseId, responseNode);

			const conversation = this.createConversationPair(responseNode);

			if (!conversation || !conversation.prompt || !conversation.response) {
				return;
			}

			this.onNewConversation({ conversationId: responseId, ...conversation });
		} catch (error) {
			this.onError?.();
			
		}
	}

	waitForResponseCompletion(responseId, responseNode) {
		return new Promise((resolve, reject) => {
			let completionTimeoutId = null;
			let maxTimeoutId = null;

			const observer = new MutationObserver(() => {
				clearTimeout(maxTimeoutId);

				if (this.isResponseComplete(responseNode)) {
					clearTimeout(completionTimeoutId);

					completionTimeoutId = setTimeout(() => {
						observer.disconnect();
						resolve();
					}, OBSERVER_TIMING.responseCompletionDelay);

					return;
				}

				maxTimeoutId = setTimeout(() => {
					observer.disconnect();
					clearTimeout(completionTimeoutId);
					reject(`Response completion timed out for conversation ID ${responseId}`);
				}, OBSERVER_TIMING.maxResponseWait);
			});

			observer.observe(responseNode, {
				childList: true,
				subtree: true,
				characterData: true,
			});

			if (this.name === PROVIDER_NAME.chatgpt) {
				// Observe the conversation container for changes in the turn state to detect response completion
				const conversationContainer = responseNode.closest(this.selectors.conversationContainer);

				if (conversationContainer) {
					observer.observe(conversationContainer, {
						attributes: true,
						attributeFilter: [this.selectors.conversationContainerStateAttribute],
					});
				}
			}

			if (this.isResponseComplete(responseNode)) {
				completionTimeoutId = setTimeout(() => {
					observer.disconnect();
					resolve();
				}, OBSERVER_TIMING.responseCompletionDelay);
			}
		});
	}

	isResponseComplete(responseNode) {
		if (!this.selectors.responseLoadedIndicator) {
			return true;
		}

		const hasIndicator = document.querySelector(this.selectors.responseLoadedIndicator) !== null;

		return hasIndicator;
	}

	findPromptForResponse(responseNode) {
		let searchNode = responseNode;

		while (searchNode) {
			let currentNode = searchNode.previousSibling;

			while (currentNode) {
				if (currentNode.nodeType === Node.ELEMENT_NODE) {
					if (currentNode.matches(this.selectors.prompt)) {
						return currentNode;
					}

					const inner = currentNode.querySelector(this.selectors.prompt);

					if (inner) {
						return inner;
					}
				}

				currentNode = currentNode.previousSibling;
			}

			searchNode = searchNode.parentElement;
		}

		
		return null;
	}

	createConversationPair(responseNode) {
		const prompt = this.findPromptForResponse(responseNode);

		return {
			prompt,
			response: responseNode,
			provider: this.name,
			timestamp: new Date().toISOString(),
		};
	}

	/**
	 * Clean up all observers, timers, and tracked state
	 */
	dispose() {
		this.mutationObserver.disconnect();

		for (const detail of Object.values(this.pendingDetails)) {
			clearTimeout(detail.timeoutId);
		}

		this.pendingDetails = {};
		this.interactionTracker.reset();

		
	}

	/**
	 * Detect new conversation from mutations (Template Method - required override)
	 */
	detectNewConversation(addedNodes, removedNodes) {
		throw new Error("detectNewConversation() must be implemented by subclass");
	}

	/**
	 * Detect additional content from mutations (Template Method - optional override)
	 */
	detectAdditionalContent(addedNodes, removedNodes) {
		return null;
	}
}
