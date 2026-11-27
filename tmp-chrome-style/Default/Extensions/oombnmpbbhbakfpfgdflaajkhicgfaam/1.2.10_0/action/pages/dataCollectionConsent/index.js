async function hasDataCollectionPermissions() {
	const allRequiredPermissions = await getAllRequiredPermissions();
	const permissionsCheck = await chrome.runtime.sendMessage({
		msg: "check-permissions",
		permissions: { data_collection: allRequiredPermissions.data_collection },
	});

	return permissionsCheck?.isGranted;
}

hasDataCollectionPermissions().then((hasPermissions) => {
	if (hasPermissions) {
		return;
	}

	document.body.appendChild(
		new DataCollectionConsentDialog({
			onDecline: async () => {
				const currentTab = await chrome.tabs.getCurrent();
				chrome.tabs.remove(currentTab.id);
			},
		}).node,
	);
});

document.body.appendChild(new Header().node);

document.body.appendChild(new MainContent().node);

document.body.appendChild(new Footer().node);
