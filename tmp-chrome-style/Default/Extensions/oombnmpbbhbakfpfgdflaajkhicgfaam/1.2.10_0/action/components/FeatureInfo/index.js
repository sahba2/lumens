class FeatureInfo extends BaseComponent {
	/**
	 * @param {Object} props
	 * @param {string} props.title
	 * @param {string} props.description
	 * @param {string} props.iconSrc
	 * @param {string} props.previewImageSrc
	 * @param {string} props.previewImageAlt
	 * @param {string} props.learnMoreLink
	 */
	constructor(props) {
		super(props);

		this.render();
	}

	render() {
		this.element = document.createElement("div");
		this.element.className = "feature-info container";

		const infoSection = document.createElement("div");
		infoSection.className = "feature-info__text-content";

		const header = document.createElement("div");
		header.className = "text-content__header";

		const icon = new Icon({
			href: this.props.iconSrc,
			className: "text-content-header__icon",
		});

		const title = document.createElement("h1");
		title.className = "text-content-header__title";
		title.innerText = this.props.title;

		header.appendChild(icon.node);
		header.appendChild(title);
		infoSection.appendChild(header);

		const featureDescription = document.createElement("div");
		featureDescription.className = "text-content__description";
		const featureDescriptionText = this.props.description;
		getDomElementsFromString(featureDescriptionText).forEach((element) => {
			featureDescription.appendChild(element);
		});

		const learnMoreLink = document.createElement("a");
		learnMoreLink.className = "text-content__learn-more-link";
		learnMoreLink.href = this.props.learnMoreLink;
		learnMoreLink.target = "_blank";
		learnMoreLink.innerText = chrome.i18n.getMessage("learn_more_link");

		const externalLinkIcon = new Icon({
			href: "../../assets/icons.svg#external-link",
			className: "learn-more-link__icon",
		});

		learnMoreLink.appendChild(externalLinkIcon.node);

		infoSection.appendChild(featureDescription);
		infoSection.appendChild(learnMoreLink);
		this.element.appendChild(infoSection);

		const previewImage = document.createElement("img");
		previewImage.className = "feature-info__preview-image";
		previewImage.src = this.props.previewImageSrc;
		previewImage.alt = this.props.previewImageAlt;

		this.element.appendChild(previewImage);

		this.node.appendChild(this.element);
	}
}
