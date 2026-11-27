class MainContent extends BaseComponent {
	/**
	 * @param {Object} props
	 */
	constructor(props) {
		super(props);

		this.init();
	}

	init() {
		this.successContent = new AllSetSection({ isVisible: false });

		this.setSectionVisibility();

		chrome.permissions.onAdded.addListener(() => {
			this.setSectionVisibility();
		});

		chrome.permissions.onRemoved.addListener(() => {
			this.setSectionVisibility();
		});

		this.render();
	}

	async setSectionVisibility() {
		this.successContent.props.isVisible = await hasDataCollectionPermissions();
	}

	render() {
		const element = document.createElement("div");
		element.classList.add("main-content", "container");

		element.appendChild(this.successContent.node);
		this.node.appendChild(element);
	}
}
