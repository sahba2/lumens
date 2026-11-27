document.body.appendChild(
	new Header({
		title: chrome.i18n.getMessage("get_more_page_header"),
		subtitle: chrome.i18n.getMessage("get_more_page_subheader"),
	}).node,
);

const mainContent = document.createElement("div");
mainContent.className = "get-more__main-content container";

chrome.storage.local.get("cfg").then(({ cfg: config }) => {
	mainContent.appendChild(new MainContent({ config }).node);
});

document.body.appendChild(mainContent);
document.body.appendChild(new Footer().node);
