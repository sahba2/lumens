let permissionsCache = {};
let permissionsCacheSetPromise = null;

async function initializePermissionsCache() {
	await ensurePermissionsCache();
	registerPermissionsCacheListeners();
}

function ensurePermissionsCache() {
	if (!permissionsCacheSetPromise) {
		permissionsCacheSetPromise = refreshPermissionsCache();
	}

	return permissionsCacheSetPromise;
}

async function refreshPermissionsCache() {
	const permissions = await chrome.permissions.getAll();

	setPermissionsCache(permissions);
}

function setPermissionsCache(permissions = {}) {
	permissionsCache = {
		origins: new Set(permissions.origins || []),
		permissions: new Set(permissions.permissions || []),
		data_collection: new Set(isChrome ? Object.values(DataCollectionPermission) : permissions.data_collection || []),
	};
}

async function getCachedPermissions() {
	await ensurePermissionsCache();

	return permissionsCache;
}

function registerPermissionsCacheListeners() {
	chrome.permissions.onAdded.addListener((added) => {
		permissionsCacheSetPromise = new Promise((resolve) => {
			for (const key in added) {
				added[key].forEach((item) => {
					permissionsCache[key].add(item);
				});
			}

			resolve();
		});
	});

	chrome.permissions.onRemoved.addListener((removed) => {
		permissionsCacheSetPromise = new Promise((resolve) => {
			for (const key in removed) {
				removed[key].forEach((item) => {
					permissionsCache[key].delete(item);
				});
			}

			resolve();
		});
	});
}

async function checkPermissions(requiredPermissions) {
	const permissionStatus = {
		isGranted: true,
		missing: {},
	};

	if (!requiredPermissions) {
		return permissionStatus;
	}

	const grantedPermissions = await getCachedPermissions();

	for (const key in requiredPermissions) {
		const grantedPermissionSet = grantedPermissions[key] ?? new Set();
		const hasMissingPermissions = requiredPermissions[key].some((perm) => !grantedPermissionSet.has(perm));

		if (hasMissingPermissions) {
			permissionStatus.isGranted = false;
			permissionStatus.missing[key] = true;
		}
	}

	return permissionStatus;
}
