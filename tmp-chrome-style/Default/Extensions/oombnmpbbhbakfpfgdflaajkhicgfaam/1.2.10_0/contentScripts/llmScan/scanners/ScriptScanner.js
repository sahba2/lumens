class ScriptScanner extends BaseScanner {
	constructor(selector, containerSelector, providerName, lineSelector) {
		super(DETECTION_TYPE.scripts);

		if (!selector) {
			throw new Error("ScriptScanner requires a selector for code blocks");
		}

		if (!containerSelector) {
			throw new Error("ScriptScanner requires a container selector for code blocks");
		}

		this.selector = selector;
		this.containerSelector = containerSelector;
		this.providerName = providerName;
		this.lineSelector = lineSelector;
	}

	async scan(element) {
		const scriptMap = new Map();
		const codeBlocks = element.querySelectorAll(this.selector);

		codeBlocks.forEach((el) => {
			let code = el.textContent;

			if (this.providerName === PROVIDER_NAME.copilot && this.lineSelector) {
				code = [...el.querySelectorAll(this.lineSelector)]
					.map((child) => child.textContent)
					.filter(Boolean)
					.join("\n");
			}

			if (!code) {
				return;
			}

			if (!scriptMap.has(code)) {
				scriptMap.set(code, []);
			}

			const codeBlockContainer = this.getElementContainer(el, this.containerSelector);

			scriptMap.get(code).push(codeBlockContainer);
		});

		return scriptMap;
	}
}
