class UrlScanner extends BaseScanner {
	constructor(groupedCitationButtonsSelector, groupedCitationsAttribute) {
		super(DETECTION_TYPE.urls);
		this.groupedCitationButtonsSelector = groupedCitationButtonsSelector;
		this.groupedCitationsAttribute = groupedCitationsAttribute;
	}

	async scan(element) {
		const urlMap = new Map();

		const anchorElements = element.querySelectorAll("a");
		const groupedCitationButtons = this.groupedCitationButtonsSelector
			? element.querySelectorAll(this.groupedCitationButtonsSelector)
			: [];

		anchorElements.forEach((el) => {
			const href = el.getAttribute("href");

			if (href) {
				if (!urlMap.has(href)) {
					urlMap.set(href, []);
				}

				urlMap.get(href).push(el);

				return;
			}

			const text = el.textContent.trim();

			if (text) {
				try {
					const url = new URL(text);

					if (url.protocol === "http:" || url.protocol === "https:") {
						if (!urlMap.has(text)) {
							urlMap.set(text, []);
						}

						urlMap.get(text).push(el);
					}
				} catch (e) {}
			}
		});

		groupedCitationButtons.forEach((el) => {
			const groupedCitationsJson = el.getAttribute(this.groupedCitationsAttribute);

			if (groupedCitationsJson) {
				try {
					const citations = JSON.parse(groupedCitationsJson);
					const urls = citations.map((citation) => citation.url);

					for (const url of urls) {
						if (!urlMap.has(url)) {
							urlMap.set(url, []);
						}

						urlMap.get(url).push(el);
					}
				} catch (e) {
					
				}
			}
		});

		return urlMap;
	}
}
