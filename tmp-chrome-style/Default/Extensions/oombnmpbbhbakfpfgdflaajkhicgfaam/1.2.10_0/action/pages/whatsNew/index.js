document.body.appendChild(
	new Header({
		title: chrome.i18n.getMessage("whats_new_page_header"),
		subtitle: chrome.i18n.getMessage("whats_new_page_subheader"),
	}).node,
);

const mainContent = document.createElement("div");
mainContent.className = "whats-new__main-content container";

async function checkRequiredPermissions() {
	const allRequiredPermissions = await getAllRequiredPermissions();
	const permissionsCheck = await chrome.runtime.sendMessage({
		msg: "check-permissions",
		permissions: {
			data_collection: allRequiredPermissions.data_collection,
		},
	});

	return permissionsCheck?.isGranted;
}

checkRequiredPermissions().then((hasRequiredPermissions) => {
	if (!hasRequiredPermissions) {
		document.body.appendChild(
			new DataCollectionConsentDialog({
				onDecline: () => {
					chrome.tabs.update({
						url: "/action/pages/getMore/index.html",
					});

					chrome.runtime.sendMessage({
						msg: "get_more_page_open",
					});
				},
			}).node,
		);
	}

	mainContent.appendChild(new MainContent().node);
});

document.body.appendChild(mainContent);

document.body.appendChild(new Footer().node);
